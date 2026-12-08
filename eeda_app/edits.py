import math

import pandas as pd
from flask import Blueprint, jsonify, request

from .core import (
    _invalidate_column_cache,
    _invalidate_stats_cache,
    datasets,
    error_response,
    find_dataset,
    make_dataset_response,
    make_json_value,
    push_undo_action,
    undo_stacks,
)


blueprint = Blueprint("edits", __name__)

CONVERTIBLE_DTYPES = ("Int64", "Float64", "string", "boolean", "datetime", "category")


def _invalid_values_message(series, invalid_mask, expected):
    examples = series.loc[invalid_mask].astype("string").drop_duplicates().head(5).tolist()
    return f"{expected} Cannot convert values: {', '.join(repr(value) for value in examples)}."


def _convert_series_dtype(series, target_dtype):
    if target_dtype == "string":
        return series.astype("string")
    if target_dtype == "category":
        return series.astype("category")
    if target_dtype in ("Int64", "Float64"):
        numeric_input = series.replace(r"^\s*$", pd.NA, regex=True)
        numeric = pd.to_numeric(numeric_input, errors="coerce")
        invalid = numeric_input.notna() & numeric.isna()
        if invalid.any():
            raise ValueError(_invalid_values_message(series, invalid, "Expected numeric values."))
        if target_dtype == "Int64":
            fractional = numeric.notna() & numeric.mod(1).ne(0)
            if fractional.any():
                raise ValueError(_invalid_values_message(
                    series,
                    fractional,
                    "Expected whole-number values for Int64.",
                ))
        try:
            return numeric.astype(target_dtype)
        except (TypeError, ValueError, OverflowError) as error:
            raise ValueError(f"Values cannot be represented as {target_dtype}: {error}") from error
    if target_dtype == "boolean":
        converted = []
        invalid = []
        boolean_values = {
            "true": True,
            "false": False,
            "yes": True,
            "no": False,
            "y": True,
            "n": False,
            "1": True,
            "0": False,
            "1.0": True,
            "0.0": False,
        }
        for value in series:
            if pd.isna(value):
                converted.append(pd.NA)
                invalid.append(False)
                continue
            normalized = str(value).strip().casefold()
            if normalized not in boolean_values:
                converted.append(pd.NA)
                invalid.append(True)
                continue
            converted.append(boolean_values[normalized])
            invalid.append(False)
        invalid_mask = pd.Series(invalid, index=series.index)
        if invalid_mask.any():
            raise ValueError(_invalid_values_message(
                series,
                invalid_mask,
                "Expected true/false, yes/no, y/n, or 1/0 values.",
            ))
        return pd.Series(converted, index=series.index, dtype="boolean")
    if target_dtype == "datetime":
        converted = pd.to_datetime(series, errors="coerce")
        invalid = series.notna() & converted.isna()
        if invalid.any():
            raise ValueError(_invalid_values_message(series, invalid, "Expected valid datetime values."))
        if not pd.api.types.is_datetime64_any_dtype(converted.dtype):
            raise ValueError("Datetime values use incompatible time zones and cannot share one dtype.")
        return converted
    raise ValueError("Choose a supported target dtype.")


@blueprint.post("/api/missing-values")
def handling_missing_values():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("A JSON missing-value request is required.")

    dataset_id = data.get("dataset_id")
    frame = find_dataset(dataset_id)
    if frame is None:
        return error_response("Dataset not found. Upload it again to continue.", 404)

    column = data.get("column")
    action = data.get("action")
    if not isinstance(column, str) or column not in frame.columns:
        return error_response("Choose a valid column.")
    if frame[column].isna().sum() == 0:
        return error_response("This column has no missing values to handle.")

    is_numeric = pd.api.types.is_numeric_dtype(frame[column])
    valid_actions = ("mean", "median", "mode", "constant", "remove_rows") if is_numeric else ("mode", "constant", "remove_rows")
    if action not in valid_actions:
        return error_response("Choose a valid action for this column type.")

    updated_frame = frame.copy()
    missing_count = int(updated_frame[column].isna().sum())

    if action == "remove_rows":
        updated_frame = updated_frame.loc[updated_frame[column].notna()].copy()
    else:
        if action == "mean":
            replacement = pd.to_numeric(updated_frame[column], errors="coerce").mean()
        elif action == "median":
            replacement = pd.to_numeric(updated_frame[column], errors="coerce").median()
        elif action == "mode":
            modes = updated_frame[column].mode(dropna=True)
            if modes.empty:
                return error_response("The column has no non-missing value to use as its mode.")
            replacement = modes.iloc[0]
        else:
            constant = data.get("constant")
            if constant is None or (isinstance(constant, str) and constant.strip() == ""):
                return error_response("Enter a constant value.")
            if is_numeric:
                try:
                    replacement = float(constant)
                    if not math.isfinite(replacement):
                        raise ValueError
                except (TypeError, ValueError):
                    return error_response("The constant must be a valid number for this numeric column.")
            else:
                replacement = str(constant)

        if pd.isna(replacement):
            return error_response("There is no valid replacement value for this column.")
        updated_frame[column] = updated_frame[column].fillna(replacement)

    if action == "remove_rows":
        description = f"Removed rows with missing values in {column}"
    elif action == "constant":
        description = f"Filled missing values in {column} with a constant"
    else:
        description = f"Filled missing values in {column} using {action}"
    push_undo_action(dataset_id, description, frame)
    datasets[dataset_id] = updated_frame
    _invalidate_column_cache(dataset_id)
    _invalidate_stats_cache(dataset_id)
    response = make_dataset_response(dataset_id, updated_frame)
    response["message"] = f"Handled {missing_count} missing value{'s' if missing_count != 1 else ''} in {column}."
    return jsonify(response)


@blueprint.post("/api/convert-dtype")
def convert_column_dtype():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("A JSON type-conversion request is required.", 400)

    dataset_id = data.get("dataset_id")
    frame = find_dataset(dataset_id)
    if frame is None:
        return error_response("Dataset not found. Upload it again to continue.", 404)

    column = data.get("column")
    target_dtype = data.get("target_dtype")
    if not isinstance(column, str) or column not in frame.columns:
        return error_response("Choose a valid column.", 400)
    if target_dtype not in CONVERTIBLE_DTYPES:
        return error_response("Choose a supported target dtype.", 400)
    if str(frame[column].dtype) == target_dtype:
        return error_response(f"{column} already uses the {target_dtype} dtype.", 409)

    try:
        converted = _convert_series_dtype(frame[column], target_dtype)
    except (TypeError, ValueError, OverflowError) as error:
        return error_response(str(error), 400)

    updated_frame = frame.copy()
    updated_frame[column] = converted
    description = f"Converted {column} from {frame[column].dtype} to {target_dtype}"
    push_undo_action(dataset_id, description, frame)
    datasets[dataset_id] = updated_frame
    _invalidate_column_cache(dataset_id)
    _invalidate_stats_cache(dataset_id)
    response = make_dataset_response(dataset_id, updated_frame)
    response["message"] = f"Converted {column} to {target_dtype}."
    return jsonify(response)


@blueprint.post("/api/columns")
def edit_columns():
    data = request.get_json()
    if not isinstance(data,dict):
        return error_response("it is not json,need json")

    dataset_id = data.get("dataset_id")
    frame = find_dataset(dataset_id)
    if frame is None:
            return error_response("File not found,try upload that again.",404)

    action = data.get("action")
    columns = data.get("columns")

    if action not in ("keep", "delete"):
        return error_response("Choose either keep or delete as the column action.")
    if not isinstance(columns, list) or not columns:
        return error_response("Select at least one column first.")
    if any(not isinstance(column, str) for column in columns):
        return error_response("Selected column names are invalid.")

    selected_columns = set(columns).intersection(frame.columns)

    if action == "keep":
        remaining_columns = []
        for column in frame.columns:
            if column in selected_columns:
                remaining_columns.append(column)

    else:
        remaining_columns = []
        for column in frame.columns:
            if column not in selected_columns:
                remaining_columns.append(column)

    if not remaining_columns:
        return error_response("This action would remove every column. Keep at least one feature.")

    updated_frame = frame[remaining_columns]
    affected = sorted(selected_columns, key=str)
    description = (
        f"Kept columns: {', '.join(affected)}"
        if action == "keep"
        else f"Deleted columns: {', '.join(affected)}"
    )
    push_undo_action(dataset_id, description, frame)
    datasets[dataset_id] = updated_frame
    _invalidate_column_cache(dataset_id)
    _invalidate_stats_cache(dataset_id)
    return jsonify(make_dataset_response(dataset_id, updated_frame))

@blueprint.post("/api/rows")
def edit_rows():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("A JSON row request is required.")

    dataset_id = data.get("dataset_id")
    frame = find_dataset(dataset_id)
    if frame is None:
        return error_response("Dataset not found. Upload it again to continue.", 404)

    action = data.get("action")
    row_ids = data.get("row_ids")
    if action not in ("keep", "delete"):
        return error_response("Choose either keep or delete as the row action.")
    if not isinstance(row_ids, list) or not row_ids:
        return error_response("Select at least one row first.")

    try:
        selected_ids = {int(row_id) for row_id in row_ids}
    except (TypeError, ValueError):
        return error_response("Selected row IDs are invalid.")

    selected = frame.index.isin(selected_ids)
    if not selected.any():
        return error_response("The selected rows are not in this dataset.")

    if action == "keep":
        updated_frame = frame.loc[selected].copy()
        description = f"Kept {selected.sum()} selected row{'s' if selected.sum() != 1 else ''}"
    else:
        updated_frame = frame.loc[~selected].copy()
        description = f"Deleted {selected.sum()} selected row{'s' if selected.sum() != 1 else ''}"

    if updated_frame.empty:
        return error_response("This action would remove every row.")

    push_undo_action(dataset_id, description, frame)
    datasets[dataset_id] = updated_frame
    _invalidate_column_cache(dataset_id)
    _invalidate_stats_cache(dataset_id)
    return jsonify(make_dataset_response(dataset_id, updated_frame))

@blueprint.post("/api/undo")
def undo_last_action():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("A JSON undo request is required.")

    dataset_id = data.get("dataset_id")
    frame = find_dataset(dataset_id)
    if frame is None:
        return error_response("Dataset not found. Upload it again to continue.", 404)

    stack = undo_stacks.get(dataset_id, [])
    if not stack:
        return error_response("There is no action to undo.", 409)

    entry = stack.pop()
    datasets[dataset_id] = entry["before"].copy()
    _invalidate_column_cache(dataset_id)
    _invalidate_stats_cache(dataset_id)
    response = make_dataset_response(dataset_id, datasets[dataset_id])
    response["message"] = f"Undid: {entry['description']}"
    response["undone_action"] = entry["description"]
    return jsonify(response)

@blueprint.post("/api/encode")
def encode_categorical_columns():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("A JSON encoding request is required.", 400)

    method = data.get("method", "onehot")
    if method not in ("onehot", "label"):
        return error_response("Choose one-hot or label encoding.", 400)

    dataset_id = data.get("dataset_id")
    frame = find_dataset(dataset_id)
    if frame is None:
        return error_response("Dataset not found. Upload it again to continue.", 404)

    columns = data.get("columns")
    if not isinstance(columns, list) or not columns:
        return error_response("Select at least one categorical column to encode.", 400)
    if any(not isinstance(column, str) for column in columns):
        return error_response("Selected column names are invalid.", 400)

    columns = list(dict.fromkeys(columns))
    categorical_columns = set(frame.select_dtypes(exclude="number").columns)
    if any(column not in categorical_columns for column in columns):
        return error_response("Choose only categorical columns from this dataset.", 400)

    updated_frame = frame.copy()
    encoding_map = {}
    if method == "onehot":
        updated_frame = pd.get_dummies(updated_frame, columns=columns, dtype=int)
        description = f"One-hot encoded columns: {', '.join(columns)}"
        message = f"One-hot encoded {len(columns)} categorical column{'s' if len(columns) != 1 else ''}."
    else:
        for column in columns:
            codes, categories = pd.factorize(frame[column], sort=False)
            updated_frame[column] = pd.Series(
                codes,
                index=frame.index,
            ).mask(codes == -1).astype("Int64")
            encoding_map[column] = [
                {"category": make_json_value(category), "code": code}
                for code, category in enumerate(categories)
            ]
        description = f"Label encoded columns: {', '.join(columns)}"
        message = (
            f"Label encoded {len(columns)} categorical column{'s' if len(columns) != 1 else ''}. "
            "Codes use first-seen category order; missing values remain missing."
        )

    push_undo_action(
        dataset_id,
        description,
        frame,
    )
    datasets[dataset_id] = updated_frame
    _invalidate_column_cache(dataset_id)
    _invalidate_stats_cache(dataset_id)

    response = make_dataset_response(dataset_id, updated_frame)
    response["message"] = message
    if method == "label":
        response["encoding_map"] = encoding_map
    return jsonify(response)


@blueprint.post("/api/handle-duplicates")
def handle_duplicate_rows():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("A JSON duplicate-row request is required.")

    dataset_id = data.get("dataset_id")
    frame = find_dataset(dataset_id)
    if frame is None:
        return error_response("Dataset not found. Upload it again to continue.", 404)

    action = data.get("action")
    valid_actions = ("keep_first", "keep_last", "remove_all")
    if action not in valid_actions:
        return error_response("Choose a valid duplicate action.")

    duplicate_count = int(frame.duplicated().sum())
    if duplicate_count == 0:
        return error_response("No duplicate rows to handle.")

    updated_frame = frame.copy()
    if action == "keep_first":
        updated_frame = updated_frame.drop_duplicates(keep="first")
    elif action == "keep_last":
        updated_frame = updated_frame.drop_duplicates(keep="last")
    else:
        # remove_all: drop every row that belongs to a duplicate group
        updated_frame = updated_frame[~updated_frame.duplicated(keep=False)]

    removed_count = len(frame) - len(updated_frame)

    description = f"Handled duplicate rows ({action})"
    push_undo_action(dataset_id, description, frame)
    datasets[dataset_id] = updated_frame
    _invalidate_column_cache(dataset_id)
    _invalidate_stats_cache(dataset_id)
    response = make_dataset_response(dataset_id, updated_frame)
    response["message"] = (
        f"Removed {removed_count} duplicate row{'s' if removed_count != 1 else ''} "
        f"({action.replace('_', ' ')})."
    )
    return jsonify(response)
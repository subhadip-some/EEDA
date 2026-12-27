import numpy as np
import pandas as pd
from flask import Blueprint, jsonify, request

from .core import (
    _invalidate_column_cache,
    _invalidate_stats_cache,
    datasets,
    error_response,
    find_dataset,
    make_dataset_response,
    push_undo_action,
)


blueprint = Blueprint("feature_engineering", __name__)


def _validate_target(frame, target):
    if not isinstance(target, str) or not target.strip():
        raise ValueError("Enter a name for the new feature.")
    target = target.strip()
    if target in frame.columns:
        raise ValueError("The feature name already exists. Choose a new name.")
    return target


def _numeric_result(frame, data):
    source = data.get("source_column")
    operation = data.get("operation")
    if not isinstance(source, str) or source not in frame.columns:
        raise ValueError("Choose a valid numeric source column.")
    if not pd.api.types.is_numeric_dtype(frame[source]):
        raise ValueError(f"{source} is not numeric.")

    values = pd.to_numeric(frame[source], errors="coerce")
    unary_operations = {
        "log": np.log,
        "log10": np.log10,
        "sqrt": np.sqrt,
        "absolute": np.abs,
    }
    if operation in unary_operations:
        if operation == "log" or operation == "log10":
            invalid = values.notna() & (values <= 0)
        elif operation == "sqrt":
            invalid = values.notna() & (values < 0)
        else:
            invalid = pd.Series(False, index=frame.index)
        if invalid.any():
            raise ValueError(f"{operation} requires {('positive' if operation != 'sqrt' else 'non-negative')} values.")
        result = unary_operations[operation](values)
    elif operation == "round":
        try:
            digits = int(data.get("operand_number", 0))
        except (TypeError, ValueError):
            raise ValueError("Round digits must be a whole number.")
        result = values.round(digits)
    elif operation in ("add", "subtract", "multiply", "divide", "power"):
        operand_column = data.get("operand_column")
        if isinstance(operand_column, str) and operand_column:
            if operand_column not in frame.columns or not pd.api.types.is_numeric_dtype(frame[operand_column]):
                raise ValueError("Choose a valid numeric operand column.")
            operand = pd.to_numeric(frame[operand_column], errors="coerce")
        else:
            try:
                operand = float(data.get("operand_number"))
            except (TypeError, ValueError):
                raise ValueError("Enter a valid numeric operand.")
        if operation == "divide":
            invalid = operand == 0 if np.isscalar(operand) else operand.eq(0)
            if (invalid if np.isscalar(operand) else invalid.any()):
                raise ValueError("Division by zero is not allowed.")
            result = values / operand
        elif operation == "add":
            result = values + operand
        elif operation == "subtract":
            result = values - operand
        elif operation == "multiply":
            result = values * operand
        else:
            result = values.pow(operand)
    else:
        raise ValueError("Choose a supported numeric operation.")
    return result.replace([np.inf, -np.inf], np.nan)


def _categorical_result(frame, data):
    source = data.get("source_column")
    operation = data.get("operation")
    if not isinstance(source, str) or source not in frame.columns:
        raise ValueError("Choose a valid categorical source column.")

    values = frame[source].astype("string")
    if operation == "uppercase":
        return values.str.upper()
    if operation == "lowercase":
        return values.str.lower()
    if operation == "trim":
        return values.str.strip()
    if operation == "title":
        return values.str.title()
    if operation == "length":
        return values.str.len()
    if operation == "replace":
        find = data.get("find_text")
        replacement = data.get("replacement_text")
        if not isinstance(find, str):
            raise ValueError("Enter text to replace.")
        if not isinstance(replacement, str):
            replacement = ""
        return values.str.replace(find, replacement, regex=False)
    if operation == "prefix":
        text = data.get("text", "")
        return text + values
    if operation == "suffix":
        text = data.get("text", "")
        return values + text
    if operation == "concatenate":
        second = data.get("second_column")
        if not isinstance(second, str) or second not in frame.columns:
            raise ValueError("Choose a valid second column.")
        separator = data.get("separator", "")
        if not isinstance(separator, str):
            separator = ""
        return values.fillna("") + separator + frame[second].astype("string").fillna("")
    if operation == "extract":
        try:
            start = int(data.get("start", 0))
            length = int(data.get("length", 1))
        except (TypeError, ValueError):
            raise ValueError("Extract start and length must be whole numbers.")
        if length < 0:
            raise ValueError("Extract length cannot be negative.")
        return values.str.slice(start=start, stop=start + length)
    raise ValueError("Choose a supported string operation.")


@blueprint.post("/api/feature-engineering")
def create_feature():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("A feature-engineering request is required.", 400)

    dataset_id = data.get("dataset_id")
    frame = find_dataset(dataset_id)
    if frame is None:
        return error_response("Dataset not found. Upload it again to continue.", 404)

    try:
        target = _validate_target(frame, data.get("target_column"))
        kind = data.get("kind")
        if kind == "numeric":
            result = _numeric_result(frame, data)
        elif kind == "categorical":
            result = _categorical_result(frame, data)
        else:
            raise ValueError("Choose numeric or categorical feature engineering.")
    except (TypeError, ValueError, OverflowError) as error:
        return error_response(str(error), 400)

    updated_frame = frame.copy()
    updated_frame[target] = result
    push_undo_action(dataset_id, f"Created feature {target}", frame)
    datasets[dataset_id] = updated_frame
    _invalidate_column_cache(dataset_id)
    _invalidate_stats_cache(dataset_id)
    response = make_dataset_response(dataset_id, updated_frame)
    response["message"] = f"Created feature {target}."
    return jsonify(response)

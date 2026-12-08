import io
import unittest

import pandas as pd

from eeda_app import create_app
from eeda_app.core import (
    _column_cache,
    _stats_cache,
    chart_history,
    datasets,
    original_files,
    undo_stacks,
)


class DtypeConversionTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app()
        self.client = self.app.test_client()
        response = self.client.post(
            "/api/upload",
            data={"file": (io.BytesIO(
                b"count,amount,enabled,when,label\n"
                b"1,1.5,true,2024-01-02,A\n"
                b" ,2.0,false,2024-02-03,B\n"
                b"3,3.25,true,2024-03-04,C\n"
                b"4,4.0,false,2024-04-05,D\n"
            ), "types.csv")},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 200)
        self.dataset_id = response.get_json()["dataset_id"]
        self.original_label_dtype = str(datasets[self.dataset_id]["label"].dtype)

    def tearDown(self):
        datasets.pop(self.dataset_id, None)
        undo_stacks.pop(self.dataset_id, None)
        original_files.pop(self.dataset_id, None)
        chart_history.pop(self.dataset_id, None)
        _column_cache.pop(self.dataset_id, None)
        _stats_cache.pop(self.dataset_id, None)

    def convert(self, column, target_dtype):
        return self.client.post(
            "/api/convert-dtype",
            json={
                "dataset_id": self.dataset_id,
                "column": column,
                "target_dtype": target_dtype,
            },
        )

    def test_supported_conversions_update_dtype_and_are_undoable(self):
        conversions = [
            ("count", "Int64"),
            ("amount", "string"),
            ("enabled", "boolean"),
            ("when", "datetime"),
            ("label", "category"),
        ]
        for column, target_dtype in conversions:
            with self.subTest(column=column, target_dtype=target_dtype):
                response = self.convert(column, target_dtype)
                self.assertEqual(response.status_code, 200)
                if target_dtype == "datetime":
                    self.assertTrue(pd.api.types.is_datetime64_any_dtype(
                        datasets[self.dataset_id][column].dtype
                    ))
                else:
                    self.assertEqual(response.get_json()["column_dtypes"][column], target_dtype)

        self.assertTrue(pd.isna(datasets[self.dataset_id]["count"].iloc[1]))
        self.assertEqual(
            datasets[self.dataset_id]["enabled"].tolist(),
            [True, False, True, False],
        )

        undo_response = self.client.post(
            "/api/undo",
            json={"dataset_id": self.dataset_id},
        )
        self.assertEqual(undo_response.status_code, 200)
        self.assertEqual(
            undo_response.get_json()["column_dtypes"]["label"],
            self.original_label_dtype,
        )

    def test_invalid_conversion_rejects_without_changing_dataset(self):
        before = datasets[self.dataset_id].copy()

        response = self.convert("label", "Int64")

        self.assertEqual(response.status_code, 400)
        self.assertIn("A", response.get_json()["error"])
        pd.testing.assert_frame_equal(datasets[self.dataset_id], before)
        self.assertEqual(undo_stacks[self.dataset_id], [])

    def test_integer_conversion_rejects_fractional_values(self):
        response = self.convert("amount", "Int64")

        self.assertEqual(response.status_code, 400)
        self.assertIn("whole-number", response.get_json()["error"])
        self.assertEqual(str(datasets[self.dataset_id]["amount"].dtype), "float64")


if __name__ == "__main__":
    unittest.main()

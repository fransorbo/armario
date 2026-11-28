import unittest

from fit import fit_report, landmarks

BODY = {"altura": 178, "pecho": 98, "cintura": 84, "cadera": 98, "entrepierna": 81,
        "hombros": 46, "brazo": 62, "preferencia": "regular"}


def size(label, **m):
    return {"label": label, "measures": m}


class FitTests(unittest.TestCase):
    def test_landmarks_order(self):
        lm = landmarks(BODY)
        self.assertGreater(lm["hombro"], lm["cintura"])
        self.assertGreater(lm["cintura"], lm["cadera"])
        self.assertGreater(lm["cadera"], lm["entrepierna"])
        self.assertEqual(lm["entrepierna"], 81)

    def test_shirt_recommends_middle_size(self):
        g = {"category": "superior", "sizes": [
            size("S", pecho=98, hombros=43, largo=70, manga=60),
            size("M", pecho=108, hombros=46, largo=73, manga=63),
            size("L", pecho=118, hombros=49, largo=76, manga=66),
        ]}
        r = fit_report(BODY, g)
        self.assertEqual(r["recommended"], "M")
        m = next(s for s in r["sizes"] if s["size"] == "M")
        self.assertEqual(m["verdict"], "Buen ajuste")
        s = next(s for s in r["sizes"] if s["size"] == "S")
        self.assertEqual(s["verdict"], "No recomendada")

    def test_flat_measures_are_doubled(self):
        g = {"category": "superior", "flat": True, "sizes": [size("M", pecho=54)]}
        z = fit_report(BODY, g)["sizes"][0]["zones"][0]
        self.assertEqual(z["garment"], 108)
        self.assertEqual(z["ease"], 10)

    def test_pants_too_small_waist(self):
        g = {"category": "inferior", "sizes": [size("30", cintura=78, cadera=100, entrepierna=81),
                                                size("32", cintura=85, cadera=104, entrepierna=81)]}
        r = fit_report(BODY, g)
        self.assertEqual(r["recommended"], "32")
        small = r["sizes"][0]
        self.assertEqual(small["zones"][0]["status"], "bad")

    def test_stretch_tolerates_negative_ease(self):
        g = {"category": "inferior", "stretch": True, "sizes": [size("30", cintura=81, cadera=100)]}
        z = fit_report(BODY, g)["sizes"][0]["zones"][0]
        self.assertNotEqual(z["status"], "bad")

    def test_pants_length_text(self):
        g = {"category": "inferior", "sizes": [size("L34", entrepierna=86), size("L30", entrepierna=74)]}
        r = fit_report(BODY, g)
        self.assertIn("apilará", r["sizes"][0]["zones"][0]["text"])
        self.assertIn("tobillo", r["sizes"][1]["zones"][0]["text"])

    def test_body_chart(self):
        g = {"category": "superior", "chart_type": "cuerpo", "sizes": [
            size("M", pecho=[94, 98], cintura=[82, 86]), size("L", pecho=[100, 104], cintura=[88, 92])]}
        r = fit_report(BODY, g)
        self.assertEqual(r["recommended"], "M")

    def test_missing_height(self):
        self.assertIn("error", fit_report({}, {"category": "superior", "sizes": [size("M", pecho=100)]}))


if __name__ == "__main__":
    unittest.main()

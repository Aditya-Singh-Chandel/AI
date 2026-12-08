import io
import os
import re
import unittest
from urllib.parse import urljoin

import httpx
from PIL import Image


class MapAssets(unittest.TestCase):
    def test_local_leaflet_resources_are_served_as_images(self):
        with httpx.Client(base_url=os.environ["DAWAGHAR_URL"],timeout=10,trust_env=False) as client:
            css = client.get("/leaflet.css")
            css.raise_for_status()
            icons = set(re.findall(r"url\((images/[^)]+\.png)\)", css.text))
            self.assertIn("images/marker-icon.png",icons)
            for path in icons | {"images/marker-icon-2x.png","images/marker-shadow.png"}:
                with self.subTest(path=path):
                    res = client.get(urljoin(str(css.url),path))
                    res.raise_for_status()
                    self.assertEqual(res.headers["Content-Type"],"image/png")
                    with Image.open(io.BytesIO(res.content)) as image:
                        image.verify()

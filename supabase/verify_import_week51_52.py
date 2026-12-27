#!/usr/bin/env python3
"""Verify import-week51-52.json scoring vs forum Top 10 + full tables."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from generate_import_week51_52 import verify
data = json.loads((Path(__file__).parent / "import-week51-52.json").read_text())
raise SystemExit(0 if verify(data) else 1)

"""Check that the operator console covers the Python service's HTTP routes."""

import re
from pathlib import Path

from app.main import create_app


def test_console_covers_python_routes():
    catalog = (
        Path(__file__).resolve().parents[3]
        / "apps/control-plane/src/lib/modules/admin/execution-plane-console.ts"
    ).read_text()
    primary = catalog.split("const PRIMARY_OPERATIONS:", 1)[1].split("\n];", 1)[0]
    console_routes = set(re.findall(r'method: "(\w+)",\s+pathTemplate: "([^"]+)"', primary))
    app = create_app()
    api_routes = {
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        for method in operations
    }
    framework_routes = {
        ("GET", route.path) for route in app.routes if "GET" in getattr(route, "methods", ())
    }
    assert console_routes == api_routes | framework_routes

"""Errors are sent as stable codes ({"code": "..."}) that the web page translates."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, status: int, code: str):
        self.status = status
        self.code = code


def not_found() -> ApiError:
    return ApiError(404, "not_found")


def install_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError):
        return JSONResponse({"code": exc.code}, status_code=exc.status)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        fields = [
            {
                "loc": [str(p) for p in e["loc"] if p != "body"],
                "type": e["type"],
                "msg": e["msg"],
            }
            for e in exc.errors()
        ]
        return JSONResponse({"code": "validation_error", "fields": fields}, status_code=422)

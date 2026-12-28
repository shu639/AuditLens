"""Built-in exercises must not select, replace or delete an imported project."""

from fastapi import HTTPException, Request


def practice(req: Request) -> bool:
    flags = req.query_params.getlist("practice")
    if not flags:
        return False
    if flags != ["1"]:
        raise HTTPException(422, "体验模式参数无效，请返回入口重试")
    return True


def cookie(req: Request, name: str) -> str:
    return name + "_practice" if practice(req) else name


def token(req: Request, name: str, sessions: dict) -> str | None:
    key = req.cookies.get(cookie(req, name))
    case = sessions.get(key)
    # Even a valid token copied into the wrong slot must not cross this boundary.
    if not case or case.get("practice", False) != practice(req):
        return None
    return key


def remove(req: Request, name: str, sessions: dict):
    key = token(req, name, sessions)
    if key and practice(req) and req.headers.get("x-case") != sessions[key]["id"]:
        raise HTTPException(409, "体验已切换，未清除其他练习")
    sessions.pop(key, None)


def require_project(req: Request):
    if practice(req):
        raise HTTPException(422, "体验仅使用内置模拟资料，请退出体验后再导入")

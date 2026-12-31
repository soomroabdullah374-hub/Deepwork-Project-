"""Postgres access with a psycopg connection pool. Rows come back as dicts."""
import threading
import time
from collections import OrderedDict
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any, Iterator

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from .config import get_settings

_pool: ConnectionPool | None = None

# When somebody last needed the database: a request, or a call. What the server does by itself (worker.py) sets own_work and
# does not count.
_used = time.monotonic()
own_work: ContextVar[bool] = ContextVar("own_work", default=False)


def quiet_for() -> float:
    """How many seconds nobody has needed the database."""
    return time.monotonic() - _used


def open_pool() -> ConnectionPool:
    global _pool
    if _pool is None:
        s = get_settings()
        _pool = ConnectionPool(
            s.database_url,
            min_size=1,
            max_size=10,
            kwargs={"row_factory": dict_row, "autocommit": False},
            # Neon closes idle connections; check before handing one out
            check=ConnectionPool.check_connection,
            open=False,
        )
        _pool.open(wait=True, timeout=30)
    return _pool


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def tx() -> Iterator[Connection]:
    """A connection inside one transaction: committed on success, rolled back on error."""
    global _used
    if not own_work.get():
        _used = time.monotonic()
    pool = open_pool()
    with pool.connection() as conn:
        yield conn


def all_rows(sql: str, params: Any = None) -> list[dict]:
    with tx() as c:
        return c.execute(sql, params).fetchall()


def one_row(sql: str, params: Any = None) -> dict | None:
    with tx() as c:
        return c.execute(sql, params).fetchone()


_kept: OrderedDict[tuple[str, str], list[dict]] = OrderedDict()   # (question, fingerprint of the answer) -> the answer
_keeping = threading.Lock()
KEEP = 24


def kept(conn: Connection, sql: str, params: Any = ()) -> list[dict]:
    """The rows of a heavy question that a screen repeats all day. The database first sends one short fingerprint of the
    answer, and the rows themselves only when it is not the same as before: what leaves the database is counted (and on
    a free plan limited) by the host."""
    mark = conn.execute(f"SELECT encode(sha256(convert_to(coalesce(string_agg(r::text, E'\\n'), ''), 'UTF8')), 'hex') AS mark "
                        f"FROM ({sql}) r", params).fetchone()["mark"]
    with _keeping:
        rows = _kept.get((sql, mark))
        if rows is not None:
            _kept.move_to_end((sql, mark))
    if rows is None:
        rows = conn.execute(sql, params).fetchall()
        with _keeping:
            _kept[(sql, mark)] = rows
            while len(_kept) > KEEP:
                _kept.popitem(last=False)
    return [dict(r) for r in rows]


def run(sql: str, params: Any = None) -> int:
    with tx() as c:
        return c.execute(sql, params).rowcount


def jsonb(value: Any) -> Jsonb:
    return Jsonb(value)

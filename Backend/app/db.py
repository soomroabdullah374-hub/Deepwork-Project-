"""Postgres access with a psycopg connection pool. Rows come back as dicts."""
from contextlib import contextmanager
from typing import Any, Iterator

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from .config import get_settings

_pool: ConnectionPool | None = None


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
    pool = open_pool()
    with pool.connection() as conn:
        yield conn


def all_rows(sql: str, params: Any = None) -> list[dict]:
    with tx() as c:
        return c.execute(sql, params).fetchall()


def one_row(sql: str, params: Any = None) -> dict | None:
    with tx() as c:
        return c.execute(sql, params).fetchone()


def run(sql: str, params: Any = None) -> int:
    with tx() as c:
        return c.execute(sql, params).rowcount


def jsonb(value: Any) -> Jsonb:
    return Jsonb(value)

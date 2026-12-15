"""架空の小さなプログラム「読書の記録」の 2 つの版。before-after-eval の例のためのもので、実在の製品ではない。

版 1: 最近の 20 件を、ID の一覧を取ってから 1 件ずつ読む。索引が無い。
版 2: 最近の 20 件を、1 つの問い合わせで読む。(reader_id, read_at) の索引を足す。
"""
import random
import sqlite3

SCHEMA = 'CREATE TABLE readings (id INTEGER PRIMARY KEY, reader_id INTEGER, book TEXT, read_at TEXT)'
INDEX = {1: [], 2: ['CREATE INDEX ix_readings_reader_read_at ON readings (reader_id, read_at)']}
MAIN_QUERY = {
    1: 'SELECT id FROM readings WHERE reader_id = ? ORDER BY read_at DESC LIMIT 20',
    2: 'SELECT book, read_at FROM readings WHERE reader_id = ? ORDER BY read_at DESC LIMIT 20',
}


def create(path, version, rows, seed=7):
    """固定の種で、DB へ直接データを入れる。読み手の数は、行の数の 1/50。"""
    rng = random.Random(seed)
    conn = sqlite3.connect(path)
    conn.execute(SCHEMA)
    readers = max(1, rows // 50)
    conn.executemany(
        'INSERT INTO readings (reader_id, book, read_at) VALUES (?, ?, ?)',
        ((rng.randint(1, readers), f'book-{rng.randint(1, 5000)}', f'2025-{rng.randint(1, 12):02d}-{rng.randint(1, 28):02d}')
         for _ in range(rows)),
    )
    for ddl in INDEX[version]:
        conn.execute(ddl)
    conn.commit()
    conn.close()


def recent(conn, version, reader_id):
    if version == 1:
        ids = [row[0] for row in conn.execute(MAIN_QUERY[1], (reader_id,))]
        return [conn.execute('SELECT book, read_at FROM readings WHERE id = ?', (i,)).fetchone() for i in ids]
    return conn.execute(MAIN_QUERY[2], (reader_id,)).fetchall()

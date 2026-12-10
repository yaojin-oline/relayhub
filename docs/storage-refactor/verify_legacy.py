#!/usr/bin/env python3
"""Back up a live SQLite DB (including WAL), upgrade only the backup, compare it."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile


def fingerprint(path):
    with sqlite3.connect(path) as db:
        schema = db.execute("""SELECT type,name,tbl_name,sql FROM sqlite_master
            WHERE name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations'
            ORDER BY type,name""").fetchall()
        tables = {}
        for (name,) in db.execute("""SELECT name FROM sqlite_master
                WHERE type='table' AND name NOT LIKE 'sqlite_%'
                AND name <> 'schema_migrations' ORDER BY name"""):
            quoted = '"' + name.replace('"', '""') + '"'
            digest = hashlib.sha256()
            count = 0
            for row in db.execute('SELECT * FROM ' + quoted + ' ORDER BY rowid'):
                digest.update(repr(row).encode('utf-8'))
                digest.update(b'\n')
                count += 1
            tables[name] = (count, digest.hexdigest())
        return schema, tables


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database', type=Path)
    parser.add_argument('--key', type=Path)
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[2]
    with tempfile.TemporaryDirectory(prefix='relayhub-legacy-') as directory:
        backup = Path(directory) / 'legacy.db'
        source = sqlite3.connect(args.database.resolve().as_uri() + '?mode=ro', uri=True)
        target = sqlite3.connect(backup)
        try:
            source.backup(target)
        finally:
            target.close()
            source.close()
        before = fingerprint(backup)
        command = ['go', 'run', './tools/storecheck']
        if args.key:
            command.extend(['-key', str(args.key.resolve())])
        command.append(str(backup))
        subprocess.run(command, cwd=repo, check=True)
        after = fingerprint(backup)
        if before != after:
            raise SystemExit('FAILED: existing schema, row counts, or row content changed')
        with sqlite3.connect(backup) as db:
            versions = [row[0] for row in db.execute('SELECT version FROM schema_migrations ORDER BY version')]
        print('PASS: existing schema, every table count, and every row hash unchanged')
        print(json.dumps({name: value[0] for name, value in after[1].items()}, ensure_ascii=False))
        print('Migration versions:', versions)


if __name__ == '__main__':
    main()

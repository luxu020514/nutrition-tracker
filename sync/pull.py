#!/usr/bin/env python3
"""Muse 侧拉取合并：从 GitHub 私有仓库拉 records.json，与本地状态去重，输出新增/变更记录 JSON。
用法: GITHUB_TOKEN=xxx python3 pull.py <owner> <repo> [path] [state.json]
Token 只从环境变量读，不写文件。去重: id 优先，其次 date|time|name|type；updatedAt 新者胜；deleted 墓碑删除。
输出: {"new_or_changed":[...], "deleted_ids":[...], "total":N}，并更新 state 文件。
Muse 拿到 new_or_changed 后逐条 addRecord 同步进营养记录 Space（先查 getDaySummary 防重复）。"""
import base64, json, os, sys, urllib.request

def key(r):
    return f"id:{r['id']}" if r.get("id") is not None else f"k:{r.get('date')}|{r.get('time')}|{r.get('name')}|{r.get('type')}"

def merge(local, remote):
    tomb = {}
    for t in (remote.get("deleted") or []) + (local.get("deleted") or []):
        tomb[t["id"]] = max(tomb.get(t["id"], 0), t.get("at", 0))
    m = {}
    for r in (local.get("records") or []) + (remote.get("records") or []):
        k = key(r)
        if k not in m or (r.get("updatedAt") or 0) >= (m[k].get("updatedAt") or 0):
            m[k] = r
    records = [r for r in m.values() if not (tomb.get(r.get("id"), 0) >= (r.get("updatedAt") or 0) and r.get("id") in tomb)]
    return {"records": sorted(records, key=lambda r: (r.get("date",""), r.get("time",""))),
            "deleted": [{"id": i, "at": a} for i, a in tomb.items()]}

def main():
    owner, repo = sys.argv[1], sys.argv[2]
    path = sys.argv[3] if len(sys.argv) > 3 else "records.json"
    state_path = sys.argv[4] if len(sys.argv) > 4 else os.path.expanduser("~/workspace/nutrition-tracker/sync/state.json")
    token = os.environ.get("GITHUB_TOKEN", "")
    req = urllib.request.Request(
        f"https://api.github.com/repos/{owner}/{repo}/contents/{path}",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req) as resp:
        remote = json.loads(base64.b64decode(json.load(resp)["content"]).decode())
    if isinstance(remote, list):
        remote = {"records": remote, "deleted": []}
    local = {"records": [], "deleted": []}
    if os.path.exists(state_path):
        local = json.load(open(state_path))
    before = {key(r): r for r in local.get("records", [])}
    merged = merge(local, remote)
    changed = [r for r in merged["records"] if before.get(key(r)) != r]
    deleted_ids = [t["id"] for t in merged["deleted"] if any(r.get("id") == t["id"] for r in local.get("records", []))]
    json.dump(merged, open(state_path, "w"), ensure_ascii=False, indent=2)
    print(json.dumps({"new_or_changed": changed, "deleted_ids": deleted_ids, "total": len(merged["records"])}, ensure_ascii=False))

if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""本地测试两轮：邀请码、邮箱验证、限流、注册/登录/退出、同步合并、墓碑、注销。
邀请码为测试专用假码，只经环境变量传入，不写进任何部署配置。"""
import json, os, secrets, subprocess, sys, tempfile, time, urllib.request, urllib.error
ROOT = os.path.dirname(os.path.abspath(__file__))
TEST_INVITE = "test-" + secrets.token_hex(8)  # 运行时生成，不入库
def call(port, method, path, data=None, token=None):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method,
        data=json.dumps(data).encode() if data is not None else None,
        headers={"Content-Type":"application/json", **({"Authorization":"Bearer "+token} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=5) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read())

def start(port, td, extra_env):
    env = {**os.environ, **extra_env}
    p = subprocess.Popen([sys.executable, os.path.join(ROOT,"server.py"),"--port",str(port),
                          "--db",os.path.join(td,"t.db")],
                         env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(50):
        try:
            s,_ = call(port,"GET","/health")
            if s==200: return p
        except Exception: time.sleep(0.1)
    raise RuntimeError("server did not start")

def run_round(port):
    # 第一阶段：非 dev 模式，邀请码 + 邮箱验证拦截（无 SMTP 时用 dev 模式拿码的等价路径在第二阶段验）
    with tempfile.TemporaryDirectory() as td:
        p = start(port, td, {"INVITE_CODES": TEST_INVITE, "INVITE_MAX_USES": "1"})
        try:
            s,h = call(port,"GET","/health"); assert s==200 and h["inviteRequired"] is True, h
            # 无邀请码 / 错邀请码拒绝
            assert call(port,"POST","/v1/auth/register",{"email":"a@example.com","password":"password123"})[0]==403
            assert call(port,"POST","/v1/auth/register",{"email":"a@example.com","password":"password123","inviteCode":"wrong"})[0]==403
            # 正确邀请码注册成功，但未验证邮箱不能登录
            s,r = call(port,"POST","/v1/auth/register",{"email":"a@example.com","password":"password123","inviteCode":TEST_INVITE})
            assert s==201 and r["emailVerified"] is False, r
            assert call(port,"POST","/v1/auth/login",{"email":"a@example.com","password":"password123"})[0]==403
            # 邀请码已用完（上限1），第二人拒绝；重复邮箱 409 在邀请码校验之后
            assert call(port,"POST","/v1/auth/register",{"email":"b@example.com","password":"password123","inviteCode":TEST_INVITE})[0]==403
            # 错误验证码拒绝
            assert call(port,"POST","/v1/auth/verify-email",{"email":"a@example.com","code":"abcdef"})[0] in (400,), "bad code"
            print(f"round port={port} phase1 PASS invite/email-gate")
        finally:
            p.terminate(); p.wait(timeout=5)
    # 第二阶段：dev 模式全流程 + 限流
    with tempfile.TemporaryDirectory() as td:
        p = start(port, td, {"ALLOW_DEV_CODE":"1", "INVITE_CODES": TEST_INVITE,
                             "INVITE_MAX_USES":"0", "AUTH_RATE_LIMIT":"12"})
        try:
            s,r = call(port,"POST","/v1/auth/register",{"email":"a@example.com","password":"password123","inviteCode":TEST_INVITE})
            assert s==201 and r.get("devCode"), r
            assert call(port,"POST","/v1/auth/register",{"email":"a@example.com","password":"password123","inviteCode":TEST_INVITE})[0]==409
            # 邮箱验证码校验
            assert call(port,"POST","/v1/auth/verify-email",{"email":"a@example.com","code":r["devCode"]})[0]==200
            s,login = call(port,"POST","/v1/auth/login",{"email":"a@example.com","password":"password123"}); assert s==200, login
            token=login["token"]
            s,me = call(port,"GET","/v1/me",token=token); assert s==200 and me["email"]=="a@example.com", me
            rec={"id":1,"type":"meal","name":"早餐","date":"2026-12-23","time":"08:00","nutrients":{"kcal":500},"updatedAt":1000}
            s,out=call(port,"POST","/v1/sync",{"records":[rec],"deleted":[]},token); assert s==200 and len(out["records"])==1,out
            older={**rec,"name":"旧","updatedAt":900}
            s,out=call(port,"POST","/v1/sync",{"records":[older],"deleted":[]},token); assert out["records"][0]["name"]=="早餐",out
            s,out=call(port,"POST","/v1/sync",{"records":[],"deleted":[{"id":1,"at":1100}]},token)
            assert out["records"]==[] and out["deleted"][0]["id"]==1,out
            s,out=call(port,"POST","/v1/sync",{"records":[rec],"deleted":[]},token); assert out["records"]==[],out
            assert call(port,"GET","/v1/sync")[0]==401
            # 退出后令牌失效
            assert call(port,"POST","/v1/auth/logout",{},token)[0]==200
            assert call(port,"GET","/v1/sync",token=token)[0]==401
            # 限流：认证请求刷超上限返回 429（本阶段已用若干次，继续刷）
            codes=[call(port,"POST","/v1/auth/login",{"email":"a@example.com","password":"wrongpass1"})[0] for _ in range(15)]
            assert 429 in codes, codes
            print(f"round port={port} phase2 PASS verify/login/sync/tombstone/logout/rate-limit")
        finally:
            p.terminate(); p.wait(timeout=5)
    # 第三阶段：注销账号
    with tempfile.TemporaryDirectory() as td:
        p = start(port, td, {"ALLOW_DEV_CODE":"1"})
        try:
            assert call(port,"POST","/v1/auth/register",{"email":"c@example.com","password":"password123"})[0]==201
            s,login=call(port,"POST","/v1/auth/login",{"email":"c@example.com","password":"password123"}); token=login["token"]
            assert call(port,"POST","/v1/account/delete",{"password":"wrongpass1"},token)[0]==403
            assert call(port,"POST","/v1/account/delete",{"password":"password123"},token)[0]==200
            assert call(port,"GET","/v1/me",token=token)[0]==401
            print(f"round port={port} phase3 PASS account-delete")
        finally:
            p.terminate(); p.wait(timeout=5)

if __name__=="__main__":
    run_round(18765); run_round(18766); print("ALL PASS (2 rounds)")

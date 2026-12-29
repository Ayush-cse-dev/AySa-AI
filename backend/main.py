import os
from datetime import timedelta
import bcrypt, jwt
from fastapi import FastAPI, Depends, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPBearer
from fastapi.staticfiles import StaticFiles
from openai import AsyncOpenAI
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from db import *

SECRET = os.environ["JWT_SECRET"]
MODELS = [m.strip() for m in os.getenv("AI_MODELS", "").split(",") if m.strip()]
KEY = os.getenv("AI_API_KEY", "")
Base.metadata.create_all(engine)
app = FastAPI(title="AySa AI")
bearer = HTTPBearer()

class Register(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
class Login(BaseModel):
    email: EmailStr
    password: str = Field(max_length=72)
class Chat(BaseModel):
    message: str = Field(min_length=1, max_length=16000)
    model: str
    conversation_id: int | None = None
class Rename(BaseModel):
    title: str = Field(min_length=1, max_length=120)

def token(u):
    return {"token": jwt.encode({"sub": str(u.id), "exp": now() + timedelta(days=1)}, SECRET, "HS256"), "name": u.name}

def me(c=Depends(bearer)) -> int:
    try:
        uid = int(jwt.decode(c.credentials, SECRET, ["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Please log in again")
    with Session() as s:
        if not s.get(User, uid): raise HTTPException(401, "Please log in again")
    return uid

def owned(s, cid, uid):
    c = s.get(Conversation, cid)
    if not c or c.user_id != uid: raise HTTPException(404, "Chat not found")
    return c

@app.post("/api/auth/register", status_code=201)
def register(b: Register):
    if len(b.password.encode()) > 72: raise HTTPException(422, "Password is too long")
    with Session() as s:
        email = b.email.lower()
        if s.scalar(select(User).where(User.email == email)): raise HTTPException(409, "Email already registered")
        u = User(name=b.name, email=email, password_hash=bcrypt.hashpw(b.password.encode(), bcrypt.gensalt()).decode())
        s.add(u); s.commit()
        return token(u)

@app.post("/api/auth/login")
def login(b: Login):
    with Session() as s:
        u = s.scalar(select(User).where(User.email == b.email.lower()))
    pw = b.password.encode()
    if not u or len(pw) > 72 or not bcrypt.checkpw(pw, u.password_hash.encode()):
        raise HTTPException(401, "Wrong email or password")
    return token(u)

@app.get("/api/models")
def models(uid=Depends(me)):
    return MODELS if KEY else []

@app.get("/api/conversations")
def conversations(uid=Depends(me)):
    with Session() as s:
        q = select(Conversation).where(Conversation.user_id == uid).order_by(Conversation.updated_at.desc())
        return [{"id": c.id, "title": c.title} for c in s.scalars(q)]

def history(s, cid):
    rows = s.scalars(select(Message).where(Message.conversation_id == cid).order_by(Message.id))
    return [{"role": m.role, "content": m.content} for m in rows]

@app.get("/api/conversations/{cid}/messages")
def messages(cid: int, uid=Depends(me)):
    with Session() as s:
        owned(s, cid, uid)
        return history(s, cid)

@app.patch("/api/conversations/{cid}")
def rename(cid: int, b: Rename, uid=Depends(me)):
    with Session() as s:
        owned(s, cid, uid).title = b.title; s.commit()
    return {"ok": True}

@app.delete("/api/conversations/{cid}", status_code=204)
def delete(cid: int, uid=Depends(me)):
    with Session() as s:
        s.delete(owned(s, cid, uid)); s.commit()

@app.post("/api/chat")
def chat(b: Chat, uid=Depends(me)):
    if not KEY: raise HTTPException(503, "AI_API_KEY is not set")
    if b.model not in MODELS: raise HTTPException(400, "Model not enabled")
    with Session() as s:
        if b.conversation_id:
            c = owned(s, b.conversation_id, uid)
        else:
            c = Conversation(user_id=uid, title=b.message[:60]); s.add(c); s.flush()
        c.updated_at = now()
        s.add(Message(conversation_id=c.id, role="user", content=b.message)); s.commit()
        past, cid = history(s, c.id)[-30:], c.id

    async def stream():
        out = ""
        try:
            client = AsyncOpenAI(api_key=KEY, base_url=os.getenv("AI_BASE_URL") or None, timeout=45, max_retries=0)
            res = await client.chat.completions.create(model=b.model, messages=past, stream=True)
            async for chunk in res:
                t = chunk.choices[0].delta.content if chunk.choices else None
                if t:
                    out += t; yield t
        except Exception as e:
            print("AI error:", e)
            yield "\n\n**The AI provider returned an error.** Check the server logs."
        finally:
            if out:
                with Session() as s:
                    if s.get(Conversation, cid):
                        s.add(Message(conversation_id=cid, role="assistant", content=out)); s.commit()
    return StreamingResponse(stream(), media_type="text/plain", headers={"X-Conversation-Id": str(cid)})

# Serves the website. Keep this at the bottom.
if os.path.isdir("../frontend/dist"):
    app.mount("/", StaticFiles(directory="../frontend/dist", html=True))
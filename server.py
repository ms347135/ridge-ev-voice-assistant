import engine as e
import os,sqlite3,json,threading,contextlib,uuid,re
from fastapi import FastAPI,Request,HTTPException,Depends
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel,Field
from starlette.concurrency import run_in_threadpool
import hmac
from pathlib import Path
from contextlib import asynccontextmanager
import numpy as np

base=e.ROOT
dsn=os.getenv('RIDGE_DATABASE_URL')
secret=base/'.session-key'
if not secret.exists():secret.write_text(uuid.uuid4().hex+uuid.uuid4().hex)
key=secret.read_bytes()
def signed(sid):return sid+"."+hmac.digest(key,sid.encode(),"sha256").hex()
@contextlib.contextmanager
def db():
    if dsn:
        import psycopg
        con=psycopg.connect(dsn)
    else:con=sqlite3.connect(os.getenv('RIDGE_DB',str(base/'ridge.sqlite')))
    try:
        with con:yield lambda sql,args=():con.execute(sql.replace('?','%s') if dsn else sql,args)
    finally:con.close()

@asynccontextmanager
async def lifespan(app):
    with db() as run:run('create table if not exists memory (sid text,car integer,body text,primary key(sid,car))')
    if not os.getenv('RIDGE_TEST'):threading.Thread(target=e.inference.warm,daemon=True).start()
    yield

app=FastAPI(title='Ridge EV Copilot',lifespan=lifespan)
@app.middleware('http')
async def session(request,call_next):
    cookie=request.cookies.get('ridge','')
    sid=cookie[:32]
    request.state.sid=sid if re.fullmatch('[a-f0-9]{32}',sid) and hmac.compare_digest(cookie.encode(),signed(sid).encode()) else uuid.uuid4().hex
    res=await call_next(request)
    if request.url.path.startswith('/api'):
        res.set_cookie('ridge',signed(request.state.sid),httponly=True,samesite='strict',max_age=604800)
        res.headers['Cache-Control']='no-store'
    return res

def history(sid,car):
    with db() as run:
        row=run('select body from memory where sid=? and car=?',(sid,car)).fetchone()
    return json.loads(row[0]) if row else []

@app.get('/api/session')
def info(request:Request):
    report=base/'docs/evaluation.json'
    return dict(cars=[{**p,**e.tools.load_vehicle_state(p['name'])} for p in e.cars],runtime=e.inference.state,
        history=[history(request.state.sid,i) for i in range(len(e.cars))],
        storage='PostgreSQL' if dsn else 'SQLite',evaluation=json.loads(report.read_text('utf8')) if report.exists() else None)

class Turn(BaseModel):
    question:str=Field(min_length=1,max_length=420)
    car:int=Field(ge=0,le=2)

locks=[threading.Lock() for _ in range(64)]
def mutex(sid):return locks[int(sid[:4],16)%64]
@app.post('/api/ask')
def ask(turn:Turn,request:Request):
    sid=request.state.sid
    if not turn.question.strip():raise HTTPException(422,'Empty question')
    with mutex(sid):
        past=history(sid,turn.car)
        response=e.answer(turn.question,turn.car,past[-1]['topic'] if past else None)
        response['question']=turn.question.strip()
        with db() as run:
            run('insert into memory(sid,car,body) values(?,?,?) on conflict(sid,car) do update set body=excluded.body',(sid,turn.car,json.dumps((past+[response])[-30:])))
    return response

@app.delete('/api/history')
def clear(request:Request):
    with mutex(request.state.sid),db() as run:run('delete from memory where sid=?',(request.state.sid,))
    return {'cleared':True}

@app.post('/api/speech')
async def speech(request:Request,lang:str='en'):
    if lang not in ('en','zh'):raise HTTPException(422,'Invalid language')
    if e.inference.state['speech']!='Whisper tiny':raise HTTPException(503,'Speech model unavailable')
    buf=bytearray()
    async for part in request.stream():
        if len(buf)+len(part)>16000*4*31:raise HTTPException(413,'Recording too long')
        buf.extend(part)
    if len(buf)<16000 or len(buf)%4:raise HTTPException(422,'Recording too short')
    audio=np.frombuffer(buf,dtype='<f4').copy()
    if not np.isfinite(audio).all() or np.max(np.abs(audio))<.005:raise HTTPException(422,'No speech detected')
    text=await run_in_threadpool(e.inference.transcribe,audio,lang)
    return {'text':text}

@app.get('/')
def index():return FileResponse(base/'dist/index.html')
app.mount('/',StaticFiles(directory=base/'dist',check_dir=False))

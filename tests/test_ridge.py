import os
import pytest
from fastapi.testclient import TestClient
import server

@pytest.fixture
def client(tmp_path,monkeypatch):
    monkeypatch.setenv('RIDGE_DB',str(tmp_path/'test.sqlite'))
    monkeypatch.setenv('RIDGE_TEST','1')
    monkeypatch.setattr(server,'dsn',None)
    with TestClient(server.app) as c:yield c

def turn(client,q,car=0):
    return client.post('/api/ask',json=dict(question=q,car=car)).json()

def test_separation(client):
    assert '268' in turn(client,'How far can I drive?')['answer']
    assert turn(client,'Why?')['memory']
    assert not turn(client,'Why?',1)['memory']
    with TestClient(server.app) as other:
        assert not any(other.get('/api/session').json()['history'])
    client.delete('/api/history')
    assert not any(client.get('/api/session').json()['history'])

def test_validation(client):
    for text,i in [('  ',0),('hi',-1),('a'*421,1),('hey',3)]:
        assert client.post('/api/ask',json={'question':text,'car':i}).status_code==422
    assert client.post('/api/speech?lang=xx',content=b'bad').status_code==422

def test_sources(client):
    assert turn(client,'为什么续航下降？')['source']['id']=='seal_cn_range'
    assert not turn(client,'Why is range dropping?',1)['source']
    assert turn(client,'Charging stopped',1)['source']['id']=='dolphin_service_en'
    assert turn(client,'我的電池電量是多少',1)['lang']=='zh'
    assert '81%' in turn(client,'我的電池電量是多少',1)['answer']

def test_read_only(client):
    assert turn(client,'Unlock my car')['tools']==[]
    assert turn(client,'Battery smoke')['topic']=='safety'
    assert '121' in turn(client,'180 km',2)['answer']
    assert '-32' in turn(client,'300公里')['answer']

def test_retention(client):
    for i in range(32):turn(client,str(i))
    h=client.get('/api/session').json()['history'][0]
    assert len(h)==30 and h[0]['question']=='2'

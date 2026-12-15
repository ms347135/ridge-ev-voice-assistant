import requests,json,time,statistics,os
from pathlib import Path
base='http://127.0.0.1:8002/api/'
s=requests.Session()
runtime=s.get(base+'session').json()['runtime']
assert runtime['router'].startswith('Qwen'),runtime
checks=[
(0,'charging','seal_fast_charge_en','preconditioning'),
(0,'charging','seal_fast_charge_en','82'),
(0,'range','seal_range_en','268'),
(2,'tires','atto_safety_en','228'),
(0,'range','seal_cn_range','268'),
(0,'charging','seal_cn_charge','八十二'),
(1,'status',None,'81%'),(2,'trip',None,'121'),(1,'other',None,'no verified'),(0,'range','seal_range_en','268'),(0,'range','seal_range_en','268'),(1,'charging','dolphin_service_en','interrupted')]
queries=[d['query'] for d in json.load(open('upstream/evals/sample_queries.json',encoding='utf8'))]+['现在电量多少？','Can I drive 180 km?','What is the price of a flight?','How far can I drive?','Why?','Why has charging stopped?']
rows=[]
for q,(car,topic,source,fact) in zip(queries,checks):
 r=s.post(base+'ask',json=dict(car=car,question=q),timeout=100);r.raise_for_status();a=r.json()
 expected={'charging':['read_vehicle','search_manual'],'range':['read_vehicle','search_manual'],'tires':['read_vehicle','search_manual'],'trip':['read_vehicle','estimate_margin'],'status':['read_vehicle'],'other':[]}[topic]
 numbers=set(__import__('re').findall(r'(?<![a-zA-Z])\d+(?:\.\d+)?',a['answer']))
 known=[{'46','268','31','39','242','244','240','241'},{'81','214','33','43','236','237','235'},{'64','301','19','27','228','234','232','233'}][car]
 known.update(__import__('re').findall(r'\d+(?:\.\d+)?',(a['source'] or {}).get('content','')))
 if topic=='trip':known.update(['180','121'])
 rows.append(dict(unsupported=sorted(numbers-known),question=q,tool=a['tools']==expected,retrieved=(a['source'] or {}).get('id')==source if source else None,task=fact in a['answer'] and a['topic']==topic and (q!='Why?' or a['memory']),router=a['prediction']==topic,ms=a['ms'],answer=a['answer'],source=(a['source'] or {}).get('id')))
 print(q,a['ms'],a['prediction'],rows[-1]['task'],flush=True)
s.delete(base+'history')
def result(k):
 v=[r[k] for r in rows if r[k]!=None]
 return f'{sum(v)} / {len(v)}'
for r in rows:r['numeric_error']=bool(r['unsupported'])
cost=float(os.getenv('RIDGE_HOURLY_USD','1'))
out=dict(hourly=cost,count=len(rows),results={'Task checks':result('task'),'Tool sequence':result('tool'),'Top source':result('retrieved'),'Raw model topic':result('router'),'Unsupported number rate':result('numeric_error'),'Median latency':str(round(statistics.median(r['ms'] for r in rows),1))+' ms','Estimated compute':f"${sum(r['ms'] for r in rows)*cost/3600000:.6f}"},note=f'Local fixtures, including six upstream examples. Compute for this run assumes USD {cost:g}/hour of processing. Exact fact checks do not measure general hallucination rates.',runtime=runtime,rows=rows)
Path('docs/evaluation.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')

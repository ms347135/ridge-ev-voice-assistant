import sys,os,re,json,time,hashlib,uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parent
sys.path[:0]=[str(ROOT/'.deps'),str(ROOT/'upstream')]
import vehicle_tools as tools
import inference
import numpy as np
from opentelemetry.sdk.trace import TracerProvider
tracer=TracerProvider().get_tracer('ridge')
cars=tools.load_vehicle_profiles()
docs=json.loads((ROOT/'upstream/data/demo_documents.json').read_text('utf8'))
tags=['charging','range','charging','tires','range','charging','glossary']
def vector(text):
    x=np.zeros(4096,dtype=np.float32)
    for word in re.findall('[a-z0-9]+|[一-龥]+',text.lower()):
        for k in (1,2,3):
            for i in range(len(word)-k+1):
                x[int.from_bytes(hashlib.blake2b(word[i:i+k].encode(),digest_size=2).digest(),'little')%4096]+=k
    return x/max(np.linalg.norm(x),1)
matrix=np.stack([vector(d['title']+' '+d['content']) for d in docs])
def retrieve(q,topic,car,lang):
    scores=matrix@vector(q)
    allowed=[i for i,d in enumerate(docs) if d['vehicle_model'] in ('General',car)]
    if not any(tags[i]==topic for i in allowed):return None
    if not allowed:return None
    i=max(allowed,key=lambda n:float(scores[n])+0.55*(docs[n]['language']==lang)+0.72*(tags[n]==topic))
    if tags[i]!=topic:return None
    return {**docs[i],'similarity':round(float(scores[i]),4)}

def answer(q,car_id,previous=None):
    with tracer.start_as_current_span('copilot.turn') as span:
        start=time.perf_counter()
        q=q.strip().lower().translate(str.maketrans('電續駛車還壓溫調開裡','电续驶车还压温调开里'))
        cn=bool(re.search('[一-龥]',q))
        lang='zh' if cn else 'en'
        def say(en,zh):return zh if cn else en
        def match(p):return re.search(p,q,re.I)
        car=cars[car_id]
        s=tools.load_vehicle_state(car['name'])
        with tracer.start_as_current_span('qwen.select'):
            predicted,score,tokens=inference.route(q)
        km=match(r'(\d{1,5}(?:\.\d+)?)\s*(?:km\b|kilomet(?:er|re)s?|公里|千米)')
        follow=False
        if match('smoke|burning smell|fire|high.voltage|brake failure|冒烟|着火|焦味|高压|刹车失灵'):topic='safety'
        elif match('unlock|open my|start the car|turn on|turn off|set the|打开|关闭|启动|解锁'):topic='other'
        elif km and not match(r'km\s*/|公里每'):topic='trip'
        elif match('tire|tyre|胎压|轮胎'):topic='tires'
        elif match('what (is|does).*soc|define.*(soc|precondit)|soc.*mean|什么是.*(电量|快充|慢充|soc)'):topic='glossary'
        elif match('charg|plug|precondition|充电|快充|慢充|充到|充電'):topic='charging'
        elif match(r'range|how far|mileage|air con|\bac\b|hvac|续航|空调|能跑|能开|續航'):topic='range'
        elif match(r'battery|status|state of charge|\bsoc\b|temperature|电量|电池|车况|温度|電量'):topic='status'
        elif previous and match('^why|^and |^what about|^tell me more|^how about|^为什么|^那|^还有|^再说'):topic=previous;follow=True
        elif predicted in ['status','range','charging','tires'] and score>.8 and match('vehicle|remaining|wheels|autonomy|distance|juice|car|气压|里程|剩余'):topic=predicted
        else:topic='other'
        if topic=='trip' and not km:topic='range'
        calls=[]
        ref=None
        if topic in ['status','range','tires','trip','charging']:
            calls.append('read_vehicle')
        if topic in ['charging','range','tires','glossary']:
            with tracer.start_as_current_span('search.manual'):
                ref=retrieve(q,topic,car['vehicle_model'],lang)
            calls.append('search_manual')
        r=s['estimated_range_km']
        if topic=='safety':
            reply=say('This demo cannot assess hazards. Seek immediate local emergency assistance for danger.','本演示无法判断危险。如有紧急危险，请立即联系当地紧急救援。')
        elif topic=='trip':
            calls.append('estimate_margin')
            distance=float(km[1])
            delta=r-distance
            reply=say(f'For {distance:g} km, the displayed {r} km estimate leaves {delta:g} km. A negative margin means a shortfall. This excludes any reserve or changes in conditions.',f'行程 {distance:g} 公里，表显续航 {r} 公里，预计余量 {delta:g} 公里。负数表示不足，未计入安全余量或路况变化。')
        elif topic=='status':
            reply=say(f"Battery {s['soc']}% · {r} km estimated range. Battery temperature {s['battery_temperature_c']} °C, outside {s['outside_temperature_c']} °C.",f"电量 {s['soc']}%，预计续航 {r} 公里。电池温度 {s['battery_temperature_c']} °C，室外 {s['outside_temperature_c']} °C。")
        elif topic=='range':
            reply=say(f"Estimated range is {r} km at {s['soc']}%. Cabin AC is "+('on.' if s['cabin_ac_on'] else 'off.'),f"当前电量 {s['soc']}%，预计续航 {r} 公里。空调"+('已开启。' if s['cabin_ac_on'] else '已关闭。'))
            if ref:reply+=' '+re.split(r'(?<=[.。])',ref['content'])[1 if follow else 0]
            elif follow:reply+=say(' No range guide is available for this vehicle.','暂无该车型的续航指南。')
        elif topic=='tires':
            a,b,c,d=s['tire_pressure_kpa'].values()
            reply=say(f'Front left / right {a} / {b} kPa. Rear left / right {c} / {d} kPa. Check the vehicle placard for the correct pressures. This simulation cannot assess roadworthiness.',f'前轮左 / 右 {a} / {b} kPa，后轮左 / 右 {c} / {d} kPa。请以车辆铭牌为准。本模拟无法判断能否安全行驶。')
        elif topic=='charging':
            reply=say('Charging is interrupted. ' if s['plug_connected'] else 'The vehicle is unplugged. ',('充电中断。' if s['plug_connected'] else '当前未连接充电枪。'))
            if ref:
                if cn and ref['language']=='en':reply+='示例指南建议先检查目标电量设置、充电站提示和电池温度警告。'
                else:
                    parts=re.split(r'(?<=[.。])\s*',ref['content'])
                    reply+=' '.join(parts[3:5] if not cn and car_id==0 and match('stop|pause|82|interrupt') else parts[:3])
            else:reply+=say('No matching charging guide is available for this profile.','没有此车型的充电指南。')
        elif topic=='glossary':
            reply=say(ref['content'],'SOC 是当前电池电量百分比。快充是直流充电，慢充是交流充电。')
        else:
            reply=say('I can check this demo vehicle’s battery, range, charging and tires, or compare a trip distance in km. I have no verified answer for that request.','我可以查询模拟车辆的电量、续航、充电和胎压，或估算行程余量。暂无可靠资料回答该问题。')
        span.set_attribute('topic',topic)
        span.set_attribute('tools',','.join(calls))
        return dict(id=uuid.uuid4().hex,question=q,answer=reply,lang=lang,topic=topic,tools=calls,source=ref,memory=follow,model=inference.state['router'],prediction=predicted,score=score,tokens=tokens,trace=format(span.get_span_context().trace_id,'032x'),ms=round((time.perf_counter()-start)*1000,1),created=int(time.time()))

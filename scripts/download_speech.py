"""Download the OpenAI Whisper tiny checkpoint into models/whisper (repository root)."""
import requests, pathlib, concurrent.futures
path=pathlib.Path(__file__).resolve().parent.parent/"models/whisper";path.mkdir(parents=True,exist_ok=True)
def get(f):
 r=requests.get('https://huggingface.co/openai/whisper-tiny/resolve/main/'+f,timeout=100);print(f,r.status_code,len(r.content),flush=True)
 if r.ok:(path/f).write_bytes(r.content)
with concurrent.futures.ThreadPoolExecutor(4) as pool:list(pool.map(get,['model.safetensors','config.json','generation_config.json','merges.txt','normalizer.json','preprocessor_config.json','special_tokens_map.json','tokenizer.json','tokenizer_config.json','vocab.json','added_tokens.json']))

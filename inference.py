"""Local inference. Restrict the language model to selecting known actions."""
import os, threading, pathlib, time, json
import numpy as np

root=pathlib.Path(__file__).resolve().parent
lock=threading.Lock()
state={'router':'loading','speech':'loading'}
labels=['range','charging','tires','status','trip','other']
def warm():
    global torch,model,tok,asr,processor,device
    import torch
    device='cuda' if torch.cuda.is_available() else 'cpu'
    state['device']=torch.cuda.get_device_name() if device=='cuda' else 'CPU'
    dtype=torch.float16 if device=='cuda' else torch.float32
    try:
        from transformers import AutoTokenizer,AutoModelForCausalLM
        path=os.getenv('RIDGE_MODEL') or str(next((pathlib.Path.home()/'.cache/huggingface/hub/models--Qwen--Qwen2.5-1.5B-Instruct/snapshots').iterdir()))
        tok=AutoTokenizer.from_pretrained(path,local_files_only=True)
        model=AutoModelForCausalLM.from_pretrained(path,torch_dtype=dtype,local_files_only=True).to(device).eval()
        state['router']='Qwen2.5-1.5B-Instruct'
    except Exception:
        import traceback; traceback.print_exc(); state['router']='rules'
    try:
        from transformers import WhisperProcessor,WhisperForConditionalGeneration
        path=str(root/'models/whisper')
        processor=WhisperProcessor.from_pretrained(path,local_files_only=True)
        asr=WhisperForConditionalGeneration.from_pretrained(path,local_files_only=True,torch_dtype=dtype).to(device).eval()
        asr.generation_config.forced_decoder_ids=None
        state['speech']='Whisper tiny'
    except Exception:
        import traceback; traceback.print_exc();state['speech']='unavailable'

def route(text):
    if not state['router'].startswith('Qwen'):return None,0,0
    with lock,torch.inference_mode():
        prompt='Classify this EV question in English or Mandarin. Output one letter. A driving range or AC efficiency. B charging an electric vehicle. C tire pressure. D read current battery percentage or vehicle status. E calculate a trip distance. F unrelated or unsupported. Question: '+text
        tokens=tok.apply_chat_template([dict(role='user',content=prompt)],add_generation_prompt=True,return_tensors='pt').to(device)
        ids=[tok.encode(c,add_special_tokens=False)[0] for c in 'ABCDEF']
        scores=model(tokens,use_cache=False).logits[0,-1,ids].float().softmax(0)
        i=int(scores.argmax())
        return labels[i],round(scores[i].item(),3),tokens.shape[1]

def transcribe(audio,lang):
    with lock,torch.inference_mode():
        batch=processor(audio,sampling_rate=16000,return_tensors='pt',return_attention_mask=True)
        x=batch.input_features.to(device,asr.dtype)
        tokens=asr.generate(x,attention_mask=batch.attention_mask.to(device),language=lang,task='transcribe',max_new_tokens=100)
        return processor.batch_decode(tokens,skip_special_tokens=True)[0].strip()

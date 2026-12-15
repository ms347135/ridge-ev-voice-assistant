"""Encode native 4K landscape and portrait cuts. See docs/footage.md."""
from pathlib import Path
import subprocess as sp
import sys

def encode(name, size, shots, gpu=False):
    args=['ffmpeg','-hide_banner','-loglevel','error','-y','-filter_complex_threads','4']
    graph=[]
    for i,(source,start,transform) in enumerate([*shots,shots[0]]):
        path=f'.temp/{source}.mp4'
        dims=sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',path],text=True).strip()
        if dims!=('3840,2160' if 'transpose' in transform else size):
            raise ValueError(f'Unexpected dimensions {dims} in {path}')
        args+=['-threads','3','-ss',str(start),'-t','1' if i==3 else '7','-i',path]
        graph.append(f'[{i}:v]{transform}fps=24,setsar=1,format=yuv444p,settb=AVTB,setpts=PTS-STARTPTS[v{i}]')
    graph+=['[v0][v1]xfade=transition=fade:duration=0.75:offset=6[a]','[a][v2]xfade=transition=fade:duration=0.75:offset=12[b]','[b][v3]xfade=transition=fade:duration=0.75:offset=18,trim=start=0.75:duration=18,setpts=PTS-STARTPTS,format=yuv420p[film]']
    codec=['-c:v','h264_nvenc','-preset','p5','-rc','vbr','-cq','22','-b:v','16M','-maxrate','28M','-bufsize','36M'] if gpu else ['-threads','5','-c:v','libx264','-preset','fast','-crf','21']
    out=Path('.temp')/(name+'.mp4')
    sp.run(args+['-filter_complex',';'.join(graph),'-map','[film]','-an',*codec,'-g','48','-movflags','+faststart',str(out)],check=True)
    info=sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,duration,nb_frames','-of','csv=p=0',str(out)],text=True).strip()
    if info!=size+',18.000000,432':raise ValueError(info)
    out.replace(Path('public')/out.name)
    hd = name.replace("-4k", "-hd")
    width = 1440 if size == "3840,2160" else 720
    sp.run(["ffmpeg","-loglevel","error","-threads","4","-i",f"public/{name}.mp4","-an","-vf",f"scale={width}:-2:flags=lanczos","-c:v","h264_nvenc","-preset","p5","-cq","24","-b:v","3500k","-maxrate","5500k","-bufsize","8000k","-g","48","-movflags","+faststart","-y",f"public/{hd}.mp4"],check=True)
    print(name,info,flush=True)

if __name__=='__main__':
    import os; os.chdir(Path(__file__).resolve().parent.parent)  # paths are relative to the repository root
    if 'wide' in sys.argv:encode('drive-4k','3840,2160',[(40412888,.15,''),(9338243,2,''),(34072167,.5,'')],True)
    if 'portrait' in sys.argv:encode('drive-portrait-4k','2160,3840',[(27444989,0,'setpts=1.16*PTS,'),(29908896,1,''),(9338243,2,'transpose=clock,')],True)

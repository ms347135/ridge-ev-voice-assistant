"""Build local, silent road reels from licensed source files listed in docs/footage.md."""
from pathlib import Path
import subprocess as sp
def reel(name,width,height,shots,crf=24):
    args=['ffmpeg','-hide_banner','-loglevel','error','-y','-filter_complex_threads','4']
    filters=[]
    for i,(source,start,crop) in enumerate(shots):
        args+=['-threads','3','-ss',str(start),'-t','7','-i',f'.temp/{source}.mp4']
        # Add a small amount of edge definition only to shots enlarged for Full HD.
        detail='unsharp=5:5:0.28:3:3:0,' if crf<24 and (source in (17026821,100219) or (source==19147672 and crop)) else ''
        filters.append(f'[{i}:v]fps=24,{crop}scale={width}:{height}:flags=lanczos+accurate_rnd,{detail}setsar=1,format=yuv444p,settb=AVTB,setpts=PTS-STARTPTS[v{i}]')
    filters+=['[v0]split[first][tail]','[first][v1]xfade=transition=fade:duration=0.75:offset=6[a]','[a][v2]xfade=transition=fade:duration=0.75:offset=12[b]','[b][tail]xfade=transition=fade:duration=0.75:offset=18,trim=start=0.75:duration=18,setpts=PTS-STARTPTS,format=yuv420p[film]']
    sp.run(args+['-filter_complex',';'.join(filters),'-map','[film]','-an','-threads','5','-c:v','libx264','-crf',str(crf),'-preset','fast','-maxrate','18M','-bufsize','36M','-g','48','-movflags','+faststart','.temp/'+name+'.mp4'],check=True)
    output=Path('.temp')/(name+'.mp4')
    dims=sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,duration,nb_frames','-of','csv=p=0',str(output)],text=True).strip()
    if dims != f'{width},{height},18.000000,432':
        raise ValueError(dims)
    output.replace(Path('public')/output.name)
    print(name,dims,flush=True)
if __name__=='__main__':
    import os; os.chdir(Path(__file__).resolve().parent.parent)  # paths are relative to the repository root
    landscape=[(40412888,0.15,''),(17026821,0.1,''),(19147672,0,'crop=1080:608:0:550,')]
    portrait=[(19147672,0,''),(40412888,1,"crop=1214:2160:1390:0,"),(100219,6.2,"crop=608:1080:'clip(t*345-593,0,1312)':0,")]
    reel('drive-1080p',1920,1080,landscape,18)
    reel('drive-portrait-1080p',1080,1920,portrait,18)
    # Keep the original lighter encodes, or regenerate them on a fresh checkout.
    if not Path('public/drive.mp4').exists():
        reel('drive',1440,810,landscape)
    if not Path('public/drive-portrait.mp4').exists():
        reel('drive-portrait',720,1280,portrait)

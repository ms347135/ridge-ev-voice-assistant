# Windows PowerShell with English and Mandarin desktop voices
Add-Type -AssemblyName System.Speech
New-Item -ItemType Directory -Force .temp |Out-Null
foreach($task in @(@('voice','Microsoft David Desktop','How far can I drive?'),@('chinese','Microsoft Huihui Desktop','我的电池电量是多少？'))){
 $voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
 $voice.SelectVoice($task[1])
 $voice.SetOutputToWaveFile((Join-Path (Get-Location) '.temp/original.wav'))
 $voice.Speak($task[2]);$voice.Dispose()
 ffmpeg -loglevel error -y -i .temp/original.wav -af 'adelay=450:all=1,apad=pad_dur=2' -ar 48000 -ac 1 (Join-Path '.temp' ($task[0]+'.wav'))
}
Set-Location (Split-Path -Parent $PSScriptRoot)

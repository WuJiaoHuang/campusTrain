import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Play } from 'lucide-react'
import { reportLesson, startLesson } from '../api/campus'
import { refreshBusiness } from '../lib/query'
import { Button, Notice } from './ui'

export function VideoLesson({ lessonId }: { lessonId: number }) {
  const player = useRef<HTMLVideoElement>(null)
  const [mediaError, setMediaError] = useState(false)
  const start = useMutation({ mutationFn: () => startLesson(lessonId) })
  const report = useMutation({ mutationFn: (seconds: number) => reportLesson(lessonId, seconds), onSettled: refreshBusiness })
  const session = start.data
  function open() {
    start.reset()
    setMediaError(false)
    start.mutate()
  }
  return <div className="video-lesson">
    {(!session || mediaError) && <Button disabled={start.isPending} onClick={open}>
      <Play size={16} />{start.isPending ? '正在获取播放地址…' : mediaError ? '重新获取播放地址' : '打开视频'}
    </Button>}
    {session && !mediaError && <div className="video-preview">
      <video ref={player} controls playsInline preload="metadata" src={session.playUrl}
        aria-label="课时视频" onError={() => setMediaError(true)} onLoadedMetadata={(event) => {
          const media = event.currentTarget
          media.currentTime = Math.min(media.duration, session.resumePositionSeconds)
        }} />
      <Button disabled={report.isPending} onClick={() => {
        const media = player.current
        if (media?.readyState) report.mutate(Math.floor(Math.min(media.currentTime, session.videoDuration)))
      }}>{report.isPending ? '正在保存…' : '保存视频学习进度'}</Button>
    </div>}
    {start.error && <Notice text={start.error.message} />}
    {mediaError && <Notice text="视频无法播放，可能已过期或文件暂不可用。" />}
    {report.error && <Notice text={`${report.error.message} 请查看页面上的课时进度。`} />}
    {report.isSuccess && <p role="status">已保存 · {report.data.progressSeconds} 秒</p>}
  </div>
}

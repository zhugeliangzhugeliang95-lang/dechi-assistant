import { useEffect, useRef, useState } from 'react'
import Cropper from 'cropperjs'
import 'cropperjs/dist/cropper.css'
import { Check, ImagePlus, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { decodePhoto, smallPhoto } from './photoFiles'
import { Feedback, message } from './ui'

function PhotopeaPanel({
  src,
  onReturn,
  onClose,
}: {
  src: string
  onReturn: (img: string) => void
  onClose: () => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false),
    [error, setError] = useState('')
  const phase = useRef<'boot' | 'open' | 'edit' | 'export' | 'returning'>('boot')
  const exportTimer = useRef<number | undefined>(undefined)
  const handler = useRef(onReturn)
  handler.current = onReturn
  const origin = 'https://www.photopea.com'
  useEffect(() => {
    let active = true
    const deadline = window.setTimeout(() => {
      if (phase.current !== 'edit') setError('外部编辑器还未就绪。可以关闭并继续本机修图。')
    }, 35000)
    async function receive(e: MessageEvent) {
      if (
        e.origin !== origin ||
        !frame.current?.contentWindow ||
        e.source !== frame.current.contentWindow
      )
        return
      if (e.data === 'done' && phase.current === 'boot') {
        phase.current = 'open'
        try {
          const bytes = Uint8Array.from(atob(src.split(',')[1]), (c) => c.charCodeAt(0)).buffer
          frame.current.contentWindow.postMessage(bytes, origin, [bytes])
        } catch {
          setError('这张照片未能送入编辑器。')
        }
      } else if (e.data === 'done' && phase.current === 'open') {
        phase.current = 'edit'
        setReady(true)
        setError('')
        clearTimeout(deadline)
      } else if (phase.current === 'export' && e.data instanceof ArrayBuffer) {
        phase.current = 'returning'
        clearTimeout(exportTimer.current)
        try {
          const result = await decodePhoto(new File([e.data], 'edited.jpg', { type: 'image/jpeg' }))
          if (active) handler.current(result)
        } catch (err) {
          if (active) {
            setError(message(err))
            phase.current = 'edit'
            setReady(true)
          }
        }
      }
    }
    window.addEventListener('message', receive)
    return () => {
      active = false
      clearTimeout(deadline)
      clearTimeout(exportTimer.current)
      window.removeEventListener('message', receive)
    }
  }, [src])
  return (
    <section className="external-editor">
      <div className="panel-title">
        <h3>Photopea 精修</h3>
        <button className="text-link" onClick={onClose}>
          关闭编辑器
        </button>
      </div>
      <iframe
        ref={frame}
        title="Photopea 在线修图"
        src={
          'https://www.photopea.com/#' +
          encodeURIComponent(JSON.stringify({ environment: { lang: 'zh' } }))
        }
        referrerPolicy="no-referrer"
      />
      <button
        className="button"
        disabled={!ready}
        onClick={() => {
          phase.current = 'export'
          setReady(false)
          setError('')
          exportTimer.current = window.setTimeout(() => {
            if (phase.current === 'export') {
              phase.current = 'edit'
              setReady(true)
              setError('取回超时。可重试，或在 Photopea 中导出 JPEG 后重新选入相册。')
            }
          }, 30000)
          frame.current?.contentWindow?.postMessage('app.activeDocument.saveToOE("jpg");', origin)
        }}
      >
        {ready ? '取回修好的照片' : '等候编辑器'}
      </button>
      <Feedback error={error} />
    </section>
  )
}
export default function PhotoSlotEditor({
  initial,
  onUse,
  onClose,
}: {
  initial: string
  onUse: (value: string) => void
  onClose: () => void
}) {
  const [src, setSrc] = useState(initial),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false),
    [light, setLight] = useState(0),
    [external, setExternal] = useState(false)
  const [consent, setConsent] = useState(false),
    [ratio, setRatio] = useState('自由')
  const imageRef = useRef<HTMLImageElement>(null),
    cropper = useRef<Cropper | null>(null),
    serial = useRef(0)
  useEffect(
    () => () => {
      serial.current++
    },
    [],
  )
  useEffect(() => {
    if (!src || !imageRef.current || external) return
    setReady(false)
    setRatio('自由')
    setLight(0)
    const c = new Cropper(imageRef.current, {
      viewMode: 1,
      dragMode: 'move',
      autoCropArea: 0.92,
      responsive: true,
      background: false,
      checkOrientation: false,
      ready() {
        setReady(true)
      },
    })
    cropper.current = c
    return () => {
      c.destroy()
      cropper.current = null
    }
  }, [src, external])
  function output() {
    const canvas = cropper.current?.getCroppedCanvas({
      maxWidth: 1400,
      maxHeight: 1400,
      fillColor: '#fff',
      imageSmoothingQuality: 'high',
    })
    if (!canvas || !canvas.width) throw Error('裁切区域还没准备好。')
    if (light) {
      const g = canvas.getContext('2d')!,
        pixels = g.getImageData(0, 0, canvas.width, canvas.height),
        scale = 2 ** (light / 100)
      for (let i = 0; i < pixels.data.length; i += 4) {
        pixels.data[i] *= scale
        pixels.data[i + 1] *= scale
        pixels.data[i + 2] *= scale
      }
      g.putImageData(pixels, 0, 0)
    }
    return smallPhoto(canvas)
  }
  return (
    <section className="slot-editor">
      <div className="panel-title">
        <h3>编辑这张实拍</h3>
        <button className="text-link" onClick={onClose}>
          关闭
        </button>
      </div>
      {external ? (
        <PhotopeaPanel
          src={src}
          onClose={() => setExternal(false)}
          onReturn={(v) => {
            setSrc(v)
            setExternal(false)
            setConsent(false)
          }}
        />
      ) : (
        <>
          <label className="button secondary file-button">
            <ImagePlus size={17} />
            {busy ? '正在读图…' : src ? '更换这张照片' : '从相册选择照片'}
            <input
              type="file"
              accept="image/jpeg,image/png"
              disabled={busy}
              onChange={async (e) => {
                const f = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!f) return
                const id = ++serial.current
                setBusy(true)
                setError('')
                try {
                  const v = await decodePhoto(f)
                  if (id === serial.current) {
                    setSrc(v)
                    setConsent(false)
                  }
                } catch (err) {
                  if (id === serial.current) setError(message(err))
                } finally {
                  if (id === serial.current) setBusy(false)
                }
              }}
            />
          </label>
          {src && (
            <>
              <div
                className="crop-surface"
                style={{ filter: 'brightness(' + 2 ** (light / 100) + ')' }}
              >
                <img ref={imageRef} src={src} alt="可拖动的裁切区域" />
              </div>
              <div className="crop-controls">
                {['自由', '正方形', '人像 4:5'].map((s, i) => (
                  <button
                    key={s}
                    aria-pressed={ratio === s}
                    onClick={() => {
                      setRatio(s)
                      cropper.current?.setAspectRatio([NaN, 1, 0.8][i])
                    }}
                  >
                    {s}
                  </button>
                ))}
                <button aria-label="放大照片" onClick={() => cropper.current?.zoom(0.1)}>
                  <ZoomIn size={17} />
                </button>
                <button aria-label="缩小照片" onClick={() => cropper.current?.zoom(-0.1)}>
                  <ZoomOut size={17} />
                </button>
                <button aria-label="向左旋转照片" onClick={() => cropper.current?.rotate(-90)}>
                  <RotateCcw size={17} />
                </button>
                <button
                  onClick={() => {
                    cropper.current?.reset()
                    cropper.current?.setAspectRatio(NaN)
                    setRatio('自由')
                    setLight(0)
                  }}
                >
                  重置编辑
                </button>
              </div>
              <label className="field">
                亮度 · {light}
                <input
                  type="range"
                  min="-40"
                  max="40"
                  value={light}
                  onChange={(e) => setLight(Number(e.target.value))}
                />
              </label>
              <button
                className="button"
                disabled={!ready}
                onClick={() => {
                  try {
                    onUse(output())
                  } catch (err) {
                    setError(message(err))
                  }
                }}
              >
                <Check size={16} />
                用在我的主页
              </button>
              <details className="editor-detail">
                <summary>使用 Photopea 深度修图</summary>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  同意在外部 Photopea 编辑器中打开这一张照片。
                </label>
                <button
                  className="button secondary"
                  disabled={!consent || !ready}
                  onClick={() => {
                    try {
                      const v = output()
                      setSrc(v)
                      setExternal(true)
                    } catch (err) {
                      setError(message(err))
                    }
                  }}
                >
                  打开 Photopea 编辑器
                </button>
              </details>
            </>
          )}
        </>
      )}
      <Feedback error={error} />
    </section>
  )
}

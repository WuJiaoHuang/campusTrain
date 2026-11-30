import * as Dialog from '@radix-ui/react-dialog'
import { AlertCircle, BookOpen, GraduationCap, LoaderCircle, X } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`button ${className}`} {...props} />
}
export function Brand() {
  return <div className="brand"><span className="brand-mark"><GraduationCap size={22} /></span>
    <div><strong>CampusTrain</strong><small>智能培训与学习平台</small></div>
  </div>
}
export function Heading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>
}
export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <section className="section"><div className="section-heading"><h2>{title}</h2>{action}</div>{children}</section>
}
export function Notice({ text, retry }: { text: string; retry?: () => void }) {
  return <div role="alert" className="notice"><AlertCircle size={17} /><span>{text}</span>
    {retry && <Button onClick={retry}>重新加载</Button>}
  </div>
}
export function QueryStatus({ pending, error, retry }: { pending: boolean; error: Error | null; retry?: () => void }) {
  if (error) return <Notice text={error.message} retry={retry} />
  return pending ? <div role="status" className="loading"><LoaderCircle className="spin" size={18} /> 正在加载</div> : null
}
export function Empty({ text, action }: { text: string; action?: ReactNode }) {
  return <div className="empty"><BookOpen size={22} /><p>{text}</p>{action}</div>
}
export function Badge({ children, tone = '' }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>
}
export function Pagination({ page, pages, select }: { page: number; pages: number; select: (page: number) => void }) {
  if (pages <= 1) return null
  return <nav className="pagination" aria-label="分页">
    <Button disabled={page <= 1} onClick={() => select(page - 1)}>上一页</Button>
    <span>{page} / {pages} 页</span>
    <Button disabled={page >= pages} onClick={() => select(page + 1)}>下一页</Button>
  </nav>
}
export function ConfirmDialog({ title, description, label, busy, error, onConfirm, onClose }: {
  title: string; description: string; label: string; busy: boolean; error?: string;
  onConfirm: () => void; onClose: () => void
}) {
  return <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
    <Dialog.Portal><Dialog.Overlay className="overlay" />
      <Dialog.Content className="modal">
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description>{description}</Dialog.Description>
        {error && <Notice text={error} />}
        <div className="actions">
          <Dialog.Close asChild><Button disabled={busy}>返回</Button></Dialog.Close>
          <Button className="primary" disabled={busy || Boolean(error)} onClick={onConfirm}>{busy ? '正在提交…' : label}</Button>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
export function Drawer({ title, className = '', children, onClose }: {
  title: string; className?: string; children: ReactNode; onClose: () => void
}) {
  return <Dialog.Root open onOpenChange={(open) => { if (!open) onClose() }}>
    <Dialog.Portal><Dialog.Overlay className="overlay" />
      <Dialog.Content className={`drawer ${className}`} aria-describedby={undefined}>
        <div className="drawer-heading"><Dialog.Title>{title}</Dialog.Title>
          <Dialog.Close asChild><Button className="icon" aria-label="关闭"><X size={20} /></Button></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

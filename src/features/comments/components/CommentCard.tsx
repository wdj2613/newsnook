import { Flame, ThumbsDown, ThumbsUp, User } from 'lucide-react'
import type { CommentItem, CommentQuote } from '../types'

interface Props {
  comment: CommentItem
}

function QuoteTree({ quotes }: { quotes: CommentQuote[] }) {
  if (!quotes || quotes.length === 0) return null

  return (
    <div className="my-2 space-y-2 rounded-control bg-sunken p-3 text-ui leading-relaxed">
      {quotes.map((q, index) => (
        <div
          key={q.id || index}
          className={`${index > 0 ? 'border-t border-rule pt-2' : ''}`}
        >
          <div className="flex items-center justify-between text-meta text-secondary">
            <span className="font-normal text-secondary">
              {q.floorNumber ? `${q.floorNumber}楼 ` : ''}
              {q.author}
              {q.location && <span className="ml-1 text-label">[{q.location}]</span>}
            </span>
          </div>
          <p className="mt-0.5 text-secondary whitespace-pre-wrap">{q.content}</p>
        </div>
      ))}
    </div>
  )
}

export function CommentCard({ comment }: Props) {
  return (
    <article className="rounded-card bg-raised p-3">
      <div className="flex items-start justify-between gap-3">
        {/* 用户信息与头像 */}
        <div className="flex items-center gap-2.5 min-w-0">
          {comment.avatar ? (
            <img
              src={comment.avatar}
              alt={comment.author}
              className="size-7 shrink-0 rounded-full object-cover border border-rule"
              loading="lazy"
              onError={(e) => {
                ;(e.target as HTMLElement).style.display = 'none'
              }}
            />
          ) : (
            <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-rule text-secondary">
              <User size={14} />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-ui font-normal text-primary">
                {comment.author}
              </span>
              {comment.location && (
                <span className="shrink-0 text-label text-secondary">
                  [{comment.location}]
                </span>
              )}
              {comment.isHot && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.2 text-label font-normal bg-accent-wash text-primary">
                  <Flame size={10} />
                  热门
                </span>
              )}
            </div>
            <span className="block text-label text-secondary">
              {comment.createTimeFormatted}
            </span>
          </div>
        </div>

        {/* 赞踩互动 */}
        <div className="flex shrink-0 items-center gap-2 text-meta text-secondary">
          {comment.voteCount > 0 && (
            <span className="inline-flex items-center gap-0.5 text-secondary">
              <ThumbsUp size={12} className="text-accent/80" />
              {comment.voteCount}
            </span>
          )}
          {Boolean(comment.againstCount && comment.againstCount > 0) && (
            <span className="inline-flex items-center gap-0.5 text-secondary">
              <ThumbsDown size={12} />
              {comment.againstCount}
            </span>
          )}
        </div>
      </div>

      {/* 盖楼引用 */}
      {comment.quotes && <QuoteTree quotes={comment.quotes} />}

      {/* 评论主正文 */}
      <div className="mt-2 text-heading leading-relaxed text-primary whitespace-pre-wrap break-words">
        {comment.content}
      </div>
    </article>
  )
}

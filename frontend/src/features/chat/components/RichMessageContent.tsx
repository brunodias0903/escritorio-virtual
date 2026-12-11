import {
  BarChart3,
  Check,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  X,
} from 'lucide-react';
import { useState } from 'react';

import { chatApi } from '@/app/api';
import type { ChatAttachment, ChatPoll } from '@/shared/domain';

import { formatLanguageLabel, highlightCode } from '../model/codeHighlight';
import { parseGifMessage } from '../model/gifCatalog';
import { formatBytes } from '../model/mediaCompress';
import { parseInlineTokens, parseRichBlocks } from '../model/richText';
import styles from './RichMessageContent.module.css';
import { VoiceAudioPlayer } from './VoiceAudioPlayer';

type Props = {
  text: string;
  attachments?: readonly ChatAttachment[];
  poll?: ChatPoll;
  me: string | null;
  token?: string;
  serverId?: string;
  onVotePoll?: (optionId: string) => void;
};

function CodeBlockCard({
  language,
  title,
  code,
}: {
  language: string;
  title?: string;
  code: string;
}) {
  const [copied, setCopied] = useState(false);
  const tokens = highlightCode(code, language);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className={styles.codeCard}>
      <div className={styles.codeHeader}>
        <span className={styles.codeLang}>
          <FileCode2 size={13} aria-hidden="true" />
          <span>
            {title
              ? `${title} · ${formatLanguageLabel(language)}`
              : formatLanguageLabel(language)}
          </span>
        </span>
        <button
          type="button"
          className={styles.copyBtn}
          onClick={handleCopy}
          aria-label="Copiar código"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? 'Copiado' : 'Copiar'}</span>
        </button>
      </div>
      <pre className={styles.codePre}>
        <code>
          {tokens.map((tok, i) =>
            tok.kind === 'plain' ? (
              tok.text
            ) : (
              <span key={i} className={styles[`tok_${tok.kind}`]}>
                {tok.text}
              </span>
            ),
          )}
        </code>
      </pre>
    </div>
  );
}

function fileIconFor(mime: string, name: string) {
  const lower = name.toLowerCase();
  if (
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.xlsx')
  ) {
    return <FileSpreadsheet size={18} aria-hidden="true" />;
  }
  if (
    mime.includes('json') ||
    mime.includes('xml') ||
    /\.(ts|tsx|js|jsx|py|sql|md|yml|yaml|go|rs|java|cs|php|css)$/.test(lower)
  ) {
    return <FileCode2 size={18} aria-hidden="true" />;
  }
  return <FileText size={18} aria-hidden="true" />;
}

export function RichMessageContent({
  text,
  attachments = [],
  poll,
  me,
  token = '',
  serverId,
  onVotePoll,
}: Props) {
  const [lightbox, setLightbox] = useState<{
    src: string;
    downloadHref: string;
    name: string;
  } | null>(null);

  const blocks = parseRichBlocks(text);

  const totalPollVotes = poll
    ? poll.options.reduce((sum, opt) => sum + opt.votes.length, 0)
    : 0;

  return (
    <div className={styles.root}>
      {blocks.map((block, idx) => {
        if (block.kind === 'code') {
          return (
            <CodeBlockCard
              key={`code-${idx}`}
              language={block.language}
              title={block.title}
              code={block.code}
            />
          );
        }
        const gif = parseGifMessage(block.text);
        if (gif) {
          return (
            <div key={`gif-${idx}`} className={styles.imageGrid}>
              <img
                src={gif.url}
                alt={gif.title}
                title={gif.title}
                className={styles.imageThumb}
                style={{ maxWidth: 220, borderRadius: 12 }}
                loading="lazy"
              />
            </div>
          );
        }
        return (
          <p key={`p-${idx}`} className={styles.paragraph}>
            {parseInlineTokens(block.text).map((tok, tIdx) => {
              if (tok.kind === 'link') {
                return (
                  <a
                    key={tIdx}
                    href={tok.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.link}
                  >
                    {tok.text}
                  </a>
                );
              }
              if (tok.kind === 'mention') {
                return (
                  <span key={tIdx} className={styles.mention}>
                    {tok.text}
                  </span>
                );
              }
              if (tok.kind === 'code') {
                return (
                  <code key={tIdx} className={styles.inlineCode}>
                    {tok.text}
                  </code>
                );
              }
              if (tok.kind === 'bold') {
                return <strong key={tIdx}>{tok.text}</strong>;
              }
              if (tok.kind === 'italic') {
                return <em key={tIdx}>{tok.text}</em>;
              }
              if (tok.kind === 'strike') {
                return <del key={tIdx}>{tok.text}</del>;
              }
              return <span key={tIdx}>{tok.text}</span>;
            })}
          </p>
        );
      })}

      {attachments.length > 0 ? (
        <div className={styles.attachments}>
          {attachments.map((att) => {
            const src = token
              ? chatApi.attachmentUrl(att.url, token, { serverId })
              : att.url;
            const downloadHref = token
              ? chatApi.attachmentUrl(att.url, token, {
                  download: true,
                  serverId,
                })
              : att.url;
            const savedPct =
              att.originalSizeBytes && att.originalSizeBytes > att.sizeBytes
                ? Math.round(
                    ((att.originalSizeBytes - att.sizeBytes) /
                      att.originalSizeBytes) *
                      100,
                  )
                : 0;

            if (att.kind === 'image') {
              return (
                <div key={att.id} className={styles.imageCard}>
                  <button
                    type="button"
                    className={styles.imageTrigger}
                    onClick={() =>
                      setLightbox({ src, downloadHref, name: att.name })
                    }
                    aria-label={`Ampliar imagem ${att.name}`}
                  >
                    <img
                      src={src}
                      alt={att.name}
                      loading="lazy"
                      className={styles.imageThumb}
                    />
                  </button>
                  <div className={styles.mediaCaption}>
                    <span className={styles.mediaName} title={att.name}>
                      {att.name}
                    </span>
                    <span className={styles.mediaMeta}>
                      {formatBytes(att.sizeBytes)}
                      {savedPct >= 10 ? ` (-${savedPct}%)` : ''}
                    </span>
                  </div>
                </div>
              );
            }

            if (att.kind === 'video') {
              return (
                <div key={att.id} className={styles.videoCard}>
                  <video
                    src={src}
                    controls
                    playsInline
                    preload="metadata"
                    className={styles.videoPlayer}
                  />
                  <div className={styles.mediaCaption}>
                    <span className={styles.mediaName} title={att.name}>
                      <Film size={12} aria-hidden="true" />
                      {att.name}
                    </span>
                    <a
                      href={downloadHref}
                      download={att.name}
                      className={styles.downloadLink}
                      aria-label={`Baixar vídeo ${att.name}`}
                    >
                      <Download size={12} />
                      {formatBytes(att.sizeBytes)}
                    </a>
                  </div>
                </div>
              );
            }

            if (att.kind === 'audio') {
              return (
                <VoiceAudioPlayer
                  key={att.id}
                  src={src}
                  durationMs={att.durationMs}
                  waveform={att.waveform}
                  label={att.name}
                />
              );
            }

            return (
              <a
                key={att.id}
                href={downloadHref}
                download={att.name}
                className={styles.fileCard}
              >
                <span className={styles.fileIconWrap}>
                  {fileIconFor(att.mimeType, att.name)}
                </span>
                <span className={styles.fileInfo}>
                  <span className={styles.fileName}>{att.name}</span>
                  <span className={styles.fileSize}>
                    {formatBytes(att.sizeBytes)}
                  </span>
                </span>
                <Download
                  size={15}
                  className={styles.fileDownloadIcon}
                  aria-hidden="true"
                />
              </a>
            );
          })}
        </div>
      ) : null}

      {poll ? (
        <div className={styles.pollCard}>
          <div className={styles.pollHeader}>
            <BarChart3 size={14} aria-hidden="true" />
            <span className={styles.pollQuestion}>{poll.question}</span>
          </div>
          <div className={styles.pollOptions}>
            {poll.options.map((opt) => {
              const voted = me !== null && opt.votes.includes(me);
              const pct =
                totalPollVotes > 0
                  ? Math.round((opt.votes.length / totalPollVotes) * 100)
                  : 0;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`${styles.pollOptBtn} ${voted ? styles.pollOptVoted : ''}`}
                  disabled={!onVotePoll}
                  aria-pressed={voted}
                  onClick={() => onVotePoll?.(opt.id)}
                >
                  <span
                    className={styles.pollOptFill}
                    style={{ width: `${pct}%` }}
                    aria-hidden="true"
                  />
                  <span className={styles.pollOptContent}>
                    <span className={styles.pollOptLabel}>
                      {voted ? <Check size={12} aria-hidden="true" /> : null}
                      {opt.label}
                    </span>
                    <span className={styles.pollOptStats}>
                      {opt.votes.length} ({pct}%)
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className={styles.pollFooter}>
            <span>
              {totalPollVotes} {totalPollVotes === 1 ? 'voto' : 'votos'}
              {poll.multiSelect ? ' · Múltipla escolha' : ''}
            </span>
          </div>
        </div>
      ) : null}

      {lightbox ? (
        <div
          className={styles.lightboxBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label={`Visualizar ${lightbox.name}`}
          onClick={() => setLightbox(null)}
        >
          <div
            className={styles.lightboxBody}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.lightboxTop}>
              <span className={styles.lightboxTitle}>{lightbox.name}</span>
              <div className={styles.lightboxActions}>
                <a
                  href={lightbox.downloadHref}
                  download={lightbox.name}
                  className={styles.lightboxBtn}
                >
                  <Download size={14} />
                  Baixar
                </a>
                <button
                  type="button"
                  className={styles.lightboxBtn}
                  aria-label="Fechar visualização"
                  onClick={() => setLightbox(null)}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
            <img
              src={lightbox.src}
              alt={lightbox.name}
              className={styles.lightboxImg}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

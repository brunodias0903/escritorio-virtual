import {
  ArrowRight,
  BarChart3,
  Code2,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Paperclip,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';

import { chatApi } from '@/app/api';
import { FaceAvatar } from '@/features/office/components/FaceAvatar';
import { PERSON_STATUS_COLORS } from '@/features/office/model/people';
import { usePeopleStore } from '@/features/office/model/peopleStore';
import {
  CHAT_CODE_LANGUAGES,
  CHAT_MAX_ATTACHMENTS,
  CHAT_TEXT_MAX_LENGTH,
  defaultAppearance,
  emailHandle,
  errorMessage,
  matchesPerson,
  type ChatAttachment,
  type ChatCodeLanguage,
  type CreateChatPollInput,
} from '@/shared/domain';

import { CODE_LANGUAGE_LABELS } from '../model/codeHighlight';
import { encodeGifMessage } from '../model/gifCatalog';
import {
  formatBytes,
  formatDurationMs,
  prepareFileForChat,
} from '../model/mediaCompress';
import { GifPicker } from './GifPicker';
import { applyMention, mentionQuery } from '../model/mentionDraft';
import {
  startVoiceRecording,
  type VoiceRecorderHandle,
} from '../model/voiceRecorder';
import styles from './Composer.module.css';

export type ComposerSendPayload = {
  text: string;
  attachmentIds?: string[];
  poll?: CreateChatPollInput;
};

type Props = {
  placeholder: string;
  channelId?: string | null;
  serverId?: string;
  token?: string;
  onSend: (payload: ComposerSendPayload) => void;
  onTyping?: (typing: boolean) => void;
  onNotify?: (text: string) => void;
};

const MENTION_LIMIT = 8;

const ACCEPT_FILES = [
  'image/*',
  'video/*',
  'audio/*',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.csv',
  '.json',
  '.md',
  '.zip',
  '.xml',
  '.sql',
  '.yml',
  '.yaml',
  '.log',
].join(',');

export function Composer({
  placeholder,
  channelId,
  serverId,
  token,
  onSend,
  onTyping,
  onNotify,
}: Props) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [panel, setPanel] = useState<'none' | 'code' | 'poll' | 'gif'>('none');

  // Estado do compositor de bloco de código
  const [codeLang, setCodeLang] = useState<ChatCodeLanguage>('typescript');
  const [codeTitle, setCodeTitle] = useState('');
  const [codeBody, setCodeBody] = useState('');

  // Estado do criador de enquete
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollMulti, setPollMulti] = useState(false);

  // Estado da gravação de áudio estilo WhatsApp/Slack
  const [startingVoice, setStartingVoice] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const [recordLevels, setRecordLevels] = useState<number[]>([]);
  const recorderRef = useRef<VoiceRecorderHandle | null>(null);
  const mountedRef = useRef(true);
  const onTypingRef = useRef(onTyping);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stopTypingRef = useRef<number | null>(null);
  const lastTypingAtRef = useRef(0);
  const people = usePeopleStore((s) => s.people);

  useEffect(() => {
    onTypingRef.current = onTyping;
  }, [onTyping]);

  // Limpa timers e gravação somente no unmount real (nunca em re-renders quando onTyping muda)
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (stopTypingRef.current !== null) {
        window.clearTimeout(stopTypingRef.current);
      }
      recorderRef.current?.cancel();
      recorderRef.current = null;
      onTypingRef.current?.(false);
    };
  }, []);

  // Limpa anexos pendentes se o usuário trocar de canal
  const [prevChannelId, setPrevChannelId] = useState(channelId);
  if (prevChannelId !== channelId) {
    setPrevChannelId(channelId);
    setPending([]);
    setPanel('none');
  }

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(110, Math.max(24, el.scrollHeight))}px`;
  };

  useEffect(() => {
    resizeTextarea();
  }, [text]);

  const notifyTyping = (value: string) => {
    if (!onTyping) return;
    if (stopTypingRef.current !== null) {
      window.clearTimeout(stopTypingRef.current);
      stopTypingRef.current = null;
    }
    if (!value.trim()) {
      lastTypingAtRef.current = 0;
      onTyping(false);
      return;
    }
    const now = Date.now();
    if (now - lastTypingAtRef.current > 1600) {
      lastTypingAtRef.current = now;
      onTyping(true);
    }
    stopTypingRef.current = window.setTimeout(() => {
      stopTypingRef.current = null;
      lastTypingAtRef.current = 0;
      onTyping(false);
    }, 2400);
  };

  const query = mentionQuery(text);
  const options =
    query === null
      ? []
      : people.filter((p) => matchesPerson(p, query)).slice(0, MENTION_LIMIT);

  const canUpload = Boolean(token && channelId);

  const uploadFiles = async (files: File[]) => {
    if (!canUpload || !token || !channelId || files.length === 0) return;
    const remaining = CHAT_MAX_ATTACHMENTS - pending.length;
    if (remaining <= 0) {
      onNotify?.(`Limite de ${CHAT_MAX_ATTACHMENTS} anexos por mensagem.`);
      return;
    }
    const slice = files.slice(0, remaining);
    setUploading(true);
    try {
      for (const file of slice) {
        const prep = await prepareFileForChat(file);
        if (!prep.ok) {
          onNotify?.(prep.error);
          continue;
        }
        const res = await chatApi.uploadAttachment(token, {
          channel: channelId,
          serverId,
          name: prep.prepared.name,
          mimeType: prep.prepared.mimeType,
          kind: prep.prepared.kind,
          blob: prep.prepared.blob,
          originalSizeBytes: prep.prepared.originalSizeBytes,
          width: prep.prepared.width,
          height: prep.prepared.height,
          durationMs: prep.prepared.durationMs,
        });
        if (!res.ok) {
          onNotify?.(errorMessage(res.error));
          continue;
        }
        setPending((prev) => [...prev, res.data]);
      }
    } finally {
      setUploading(false);
    }
  };

  const send = () => {
    const trimmed = text.trim();
    if (!trimmed && pending.length === 0) return;
    if (stopTypingRef.current !== null) {
      window.clearTimeout(stopTypingRef.current);
      stopTypingRef.current = null;
    }
    lastTypingAtRef.current = 0;
    onTyping?.(false);
    onSend({
      text: trimmed,
      ...(pending.length > 0
        ? { attachmentIds: pending.map((a) => a.id) }
        : {}),
    });
    setText('');
    setPending([]);
  };

  const pick = (email: string) => {
    setText(applyMention(text, email));
    textareaRef.current?.focus();
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (options.length > 0) pick(options[0]!.email);
    else send();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (options.length > 0) pick(options[0]!.email);
      else send();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!canUpload) return;
    const files: File[] = [];
    for (const item of Array.from(event.clipboardData.items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      event.preventDefault();
      void uploadFiles(files);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDraggingFiles(false);
    if (!canUpload) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) {
      void uploadFiles(files);
    }
  };

  const handleStartVoice = async () => {
    if (!canUpload || startingVoice || recording || uploading) return;
    setPanel('none');
    setStartingVoice(true);
    setRecordMs(0);
    setRecordLevels([]);
    try {
      const handle = await startVoiceRecording(({ durationMs, level }) => {
        if (!mountedRef.current) return;
        setRecordMs(durationMs);
        setRecordLevels((prev) => [...prev.slice(-27), level]);
      });
      if (!mountedRef.current) {
        handle.cancel();
        return;
      }
      recorderRef.current = handle;
      setRecording(true);
    } catch {
      onNotify?.(
        'Não foi possível acessar o microfone para gravar o áudio. Verifique as permissões do navegador.',
      );
    } finally {
      if (mountedRef.current) setStartingVoice(false);
    }
  };

  const handleCancelVoice = () => {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setRecording(false);
    setRecordMs(0);
    setRecordLevels([]);
  };

  const handleSendVoice = async () => {
    if (!recorderRef.current || !token || !channelId) return;
    const handle = recorderRef.current;
    recorderRef.current = null;
    setRecording(false);
    setUploading(true);
    try {
      const note = await handle.stop();
      if (!note) {
        onNotify?.(
          'Nenhum áudio capturado. Grave por pelo menos 1 segundo antes de enviar.',
        );
        return;
      }
      const fileName = `audio-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${note.extension}`;
      const res = await chatApi.uploadAttachment(token, {
        channel: channelId,
        serverId,
        name: fileName,
        mimeType: note.mimeType,
        kind: 'audio',
        blob: note.blob,
        originalSizeBytes: note.blob.size,
        durationMs: note.durationMs,
        waveform: note.waveform,
      });
      if (!res.ok) {
        onNotify?.(errorMessage(res.error));
        return;
      }
      onSend({ text: '', attachmentIds: [res.data.id] });
    } finally {
      if (mountedRef.current) {
        setUploading(false);
        setRecordMs(0);
        setRecordLevels([]);
      }
    }
  };

  const handleSendCode = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = codeBody.trimEnd();
    if (!cleaned.trim()) return;
    const header = codeTitle.trim()
      ? `${codeLang}:${codeTitle.trim()}`
      : codeLang;
    const fenced = `\`\`\`${header}\n${cleaned}\n\`\`\``;
    const combined = text.trim() ? `${text.trim()}\n${fenced}` : fenced;
    onSend({
      text: combined.slice(0, CHAT_TEXT_MAX_LENGTH),
      ...(pending.length > 0
        ? { attachmentIds: pending.map((a) => a.id) }
        : {}),
    });
    setCodeBody('');
    setCodeTitle('');
    setText('');
    setPending([]);
    setPanel('none');
  };

  const handleSendPoll = (e: FormEvent) => {
    e.preventDefault();
    const question = pollQuestion.trim();
    const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (question.length < 2 || cleanOpts.length < 2) {
      onNotify?.('Informe a pergunta e pelo menos 2 opções para a enquete.');
      return;
    }
    onSend({
      text: '',
      poll: {
        question,
        multiSelect: pollMulti,
        options: cleanOpts.slice(0, 6),
      },
    });
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollMulti(false);
    setPanel('none');
  };

  const hasContent = Boolean(text.trim()) || pending.length > 0;

  return (
    <div
      className={`${styles.wrapper} ${draggingFiles ? styles.wrapperDrag : ''}`}
      onDragOver={(e) => {
        if (!canUpload) return;
        e.preventDefault();
        if (!draggingFiles) setDraggingFiles(true);
      }}
      onDragLeave={() => setDraggingFiles(false)}
      onDrop={handleDrop}
    >
      {draggingFiles ? (
        <div className={styles.dropHint}>
          Solte imagens, vídeos, áudios ou documentos aqui
        </div>
      ) : null}

      {options.length > 0 ? (
        <div className={styles.mentions} role="menu" aria-label="Citar alguém">
          <span className={styles.mentionsTitle}>Citar alguém</span>
          <div className={styles.mentionsList}>
            {options.map((person) => (
              <button
                key={person.email}
                type="button"
                role="menuitem"
                aria-label={`Citar ${person.name}`}
                onClick={() => pick(person.email)}
                className={styles.mention}
              >
                <div className={styles.avatarWrap}>
                  <FaceAvatar
                    appearance={
                      person.appearance ?? defaultAppearance(person.email)
                    }
                    size={28}
                  />
                  <span
                    className={styles.dot}
                    style={{
                      backgroundColor: PERSON_STATUS_COLORS[person.status],
                    }}
                  />
                </div>
                <div className={styles.mentionInfo}>
                  <span className={styles.mentionName}>{person.name}</span>
                  <span className={styles.mentionDetail}>
                    @{emailHandle(person.email)}
                    {person.role ? ` · ${person.role}` : ''}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {panel === 'code' ? (
        <form
          className={styles.toolPopover}
          onSubmit={handleSendCode}
          aria-label="Inserir bloco de código"
        >
          <div className={styles.toolPopoverHeader}>
            <span className={styles.toolPopoverTitle}>Bloco de código</span>
            <button
              type="button"
              className={styles.toolCloseBtn}
              aria-label="Fechar bloco de código"
              onClick={() => setPanel('none')}
            >
              <X size={14} />
            </button>
          </div>
          <div className={styles.codeMetaRow}>
            <select
              className={styles.toolSelect}
              aria-label="Linguagem do código"
              value={codeLang}
              onChange={(e) => setCodeLang(e.target.value as ChatCodeLanguage)}
            >
              {CHAT_CODE_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {CODE_LANGUAGE_LABELS[lang]}
                </option>
              ))}
            </select>
            <input
              type="text"
              className={styles.toolInput}
              placeholder="Arquivo (opcional, ex.: api.ts)"
              maxLength={60}
              value={codeTitle}
              onChange={(e) => setCodeTitle(e.target.value)}
            />
          </div>
          <textarea
            className={styles.codeTextarea}
            rows={5}
            placeholder="Cole ou digite o trecho de código aqui..."
            value={codeBody}
            onChange={(e) => setCodeBody(e.target.value)}
            autoFocus
            required
          />
          <div className={styles.toolFooter}>
            <button
              type="button"
              className={styles.toolCancelBtn}
              onClick={() => setPanel('none')}
            >
              Cancelar
            </button>
            <button type="submit" className={styles.toolPrimaryBtn}>
              <Code2 size={13} />
              Enviar código
            </button>
          </div>
        </form>
      ) : null}

      {panel === 'poll' ? (
        <form
          className={styles.toolPopover}
          onSubmit={handleSendPoll}
          aria-label="Criar enquete"
        >
          <div className={styles.toolPopoverHeader}>
            <span className={styles.toolPopoverTitle}>Nova enquete</span>
            <button
              type="button"
              className={styles.toolCloseBtn}
              aria-label="Fechar enquete"
              onClick={() => setPanel('none')}
            >
              <X size={14} />
            </button>
          </div>
          <input
            type="text"
            className={styles.toolInput}
            placeholder="Pergunta da enquete..."
            maxLength={200}
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            autoFocus
            required
          />
          <div className={styles.pollOptsEditor}>
            {pollOptions.map((opt, idx) => (
              <div key={idx} className={styles.pollOptRow}>
                <input
                  type="text"
                  className={styles.toolInput}
                  placeholder={`Opção ${idx + 1}`}
                  maxLength={120}
                  value={opt}
                  onChange={(e) =>
                    setPollOptions((prev) =>
                      prev.map((v, i) => (i === idx ? e.target.value : v)),
                    )
                  }
                  required={idx < 2}
                />
                {pollOptions.length > 2 ? (
                  <button
                    type="button"
                    className={styles.toolCloseBtn}
                    aria-label={`Remover opção ${idx + 1}`}
                    onClick={() =>
                      setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <X size={13} />
                  </button>
                ) : null}
              </div>
            ))}
            {pollOptions.length < 6 ? (
              <button
                type="button"
                className={styles.addOptBtn}
                onClick={() => setPollOptions((prev) => [...prev, ''])}
              >
                <Plus size={12} />
                Adicionar opção
              </button>
            ) : null}
          </div>
          <label className={styles.pollCheckRow}>
            <input
              type="checkbox"
              checked={pollMulti}
              onChange={(e) => setPollMulti(e.target.checked)}
            />
            <span>Permitir múltipla escolha</span>
          </label>
          <div className={styles.toolFooter}>
            <button
              type="button"
              className={styles.toolCancelBtn}
              onClick={() => setPanel('none')}
            >
              Cancelar
            </button>
            <button type="submit" className={styles.toolPrimaryBtn}>
              <BarChart3 size={13} />
              Publicar enquete
            </button>
          </div>
        </form>
      ) : null}

      {pending.length > 0 || uploading ? (
        <div className={styles.pendingStrip}>
          {pending.map((att) => (
            <div key={att.id} className={styles.pendingChip}>
              {att.kind === 'image' ? (
                <ImageIcon size={13} aria-hidden="true" />
              ) : att.kind === 'video' ? (
                <Film size={13} aria-hidden="true" />
              ) : (
                <FileText size={13} aria-hidden="true" />
              )}
              <span className={styles.pendingName} title={att.name}>
                {att.name}
              </span>
              <span className={styles.pendingSize}>
                {formatBytes(att.sizeBytes)}
              </span>
              <button
                type="button"
                className={styles.pendingRemove}
                aria-label={`Remover anexo ${att.name}`}
                onClick={() =>
                  setPending((prev) =>
                    prev.filter((item) => item.id !== att.id),
                  )
                }
              >
                <X size={12} />
              </button>
            </div>
          ))}
          {uploading ? (
            <div className={styles.pendingChip}>
              <Loader2 size={13} className={styles.spin} aria-hidden="true" />
              <span>Otimizando e enviando…</span>
            </div>
          ) : null}
        </div>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPT_FILES}
        className={styles.hiddenFileInput}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length > 0) void uploadFiles(files);
        }}
      />

      {panel === 'gif' ? (
        <div style={{ marginBottom: 8 }}>
          <GifPicker
            onSelect={(gif) => {
              onSend({ text: encodeGifMessage(gif) });
              setPanel('none');
            }}
            onClose={() => setPanel('none')}
          />
        </div>
      ) : null}

      {recording ? (
        <div
          className={styles.recordingBar}
          role="region"
          aria-label="Gravando mensagem de voz"
        >
          <span className={styles.recDot} aria-hidden="true" />
          <span className={styles.recTimer}>{formatDurationMs(recordMs)}</span>
          <div className={styles.recWave} aria-hidden="true">
            {Array.from({ length: 18 }, (_, i) => {
              const lvl =
                recordLevels[Math.max(0, recordLevels.length - 18 + i)] ?? 18;
              return (
                <span
                  key={i}
                  className={styles.recWaveBar}
                  style={{ height: `${Math.max(18, Math.min(100, lvl))}%` }}
                />
              );
            })}
          </div>
          <button
            type="button"
            className={styles.recCancelBtn}
            aria-label="Cancelar gravação de áudio"
            title="Cancelar"
            onClick={handleCancelVoice}
          >
            <Trash2 size={15} />
          </button>
          <button
            type="button"
            className={styles.recSendBtn}
            aria-label="Enviar áudio gravado"
            title="Enviar áudio"
            onClick={() => void handleSendVoice()}
          >
            <Send size={14} />
          </button>
        </div>
      ) : (
        <form className={styles.composerCard} onSubmit={onSubmit}>
          <textarea
            ref={textareaRef}
            rows={1}
            className={styles.input}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              notifyTyping(event.target.value);
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={placeholder}
            maxLength={CHAT_TEXT_MAX_LENGTH}
            aria-label={placeholder}
          />
          <div className={styles.toolbarRow}>
            <div className={styles.toolBtns}>
              {canUpload ? (
                <button
                  type="button"
                  className={styles.toolBtn}
                  disabled={uploading}
                  aria-label="Anexar imagem, vídeo ou documento"
                  title="Anexar imagem, vídeo ou documento"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip size={15} strokeWidth={1.7} />
                </button>
              ) : null}
              <button
                type="button"
                className={`${styles.toolBtn} ${panel === 'code' ? styles.toolBtnActive : ''}`}
                aria-label="Inserir bloco de código"
                title="Bloco de código com linguagem"
                onClick={() =>
                  setPanel((cur) => (cur === 'code' ? 'none' : 'code'))
                }
              >
                <Code2 size={15} strokeWidth={1.7} />
              </button>
              <button
                type="button"
                className={`${styles.toolBtn} ${panel === 'poll' ? styles.toolBtnActive : ''}`}
                aria-label="Criar enquete"
                title="Criar enquete"
                onClick={() =>
                  setPanel((cur) => (cur === 'poll' ? 'none' : 'poll'))
                }
              >
                <BarChart3 size={15} strokeWidth={1.7} />
              </button>
              <button
                type="button"
                className={`${styles.toolBtn} ${panel === 'gif' ? styles.toolBtnActive : ''}`}
                aria-label="Enviar GIF animado"
                title="Enviar GIF"
                onClick={() =>
                  setPanel((cur) => (cur === 'gif' ? 'none' : 'gif'))
                }
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: 0.2,
                  }}
                >
                  GIF
                </span>
              </button>
              {canUpload ? (
                <button
                  type="button"
                  className={styles.toolBtn}
                  disabled={uploading || startingVoice}
                  aria-label="Gravar mensagem de voz"
                  title="Gravar áudio (estilo WhatsApp)"
                  onClick={() => void handleStartVoice()}
                >
                  <Mic size={15} strokeWidth={1.7} />
                </button>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={!hasContent || uploading}
              className={`${styles.send} ${!hasContent || uploading ? styles.sendDisabled : ''}`}
              aria-label="Enviar mensagem"
              title="Enviar mensagem (Enter)"
            >
              <ArrowRight size={14} strokeWidth={1.9} aria-hidden={true} />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

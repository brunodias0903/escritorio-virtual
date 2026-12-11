import { Search, Send, X } from 'lucide-react';
import { useState } from 'react';

import {
  isSafeGifUrl,
  searchGifCatalog,
  type GifItem,
} from '../model/gifCatalog';
import styles from './GifPicker.module.css';

type Props = {
  onSelect: (gif: { url: string; title: string }) => void;
  onClose: () => void;
};

/** Seletor de GIFs animados estilo Google Meet (biblioteca rápida + link HTTPS). */
export function GifPicker({ onSelect, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [urlError, setUrlError] = useState('');

  const items = searchGifCatalog(query);

  const pick = (item: GifItem) => {
    onSelect({ url: item.url, title: item.title });
    onClose();
  };

  const submitCustomUrl = () => {
    const trimmed = customUrl.trim();
    if (!isSafeGifUrl(trimmed) || !trimmed.startsWith('https://')) {
      setUrlError('Use um link HTTPS válido de GIF.');
      return;
    }
    setUrlError('');
    onSelect({ url: trimmed, title: 'GIF' });
    onClose();
  };

  return (
    <div
      className={styles.picker}
      role="dialog"
      aria-label="Escolher GIF animado"
    >
      <header className={styles.header}>
        <span className={styles.title}>GIFs animados</span>
        <button
          type="button"
          className={styles.closeBtn}
          aria-label="Fechar seletor de GIF"
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </header>

      <div className={styles.searchWrap}>
        <Search size={13} className={styles.searchIcon} aria-hidden="true" />
        <input
          type="search"
          className={styles.searchInput}
          placeholder="Buscar GIF (ex.: parabéns, café, deploy…)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      <div className={styles.grid}>
        {items.length === 0 ? (
          <div className={styles.empty}>
            Nenhum GIF encontrado para “{query}”.
          </div>
        ) : (
          items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={styles.card}
              title={item.title}
              onClick={() => pick(item)}
            >
              <img
                src={item.url}
                alt={item.title}
                className={styles.thumb}
                loading="lazy"
              />
            </button>
          ))
        )}
      </div>

      <div className={styles.customRow}>
        <input
          type="url"
          className={styles.customInput}
          placeholder="Ou cole link HTTPS de GIF…"
          value={customUrl}
          onChange={(e) => {
            setCustomUrl(e.target.value);
            if (urlError) setUrlError('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submitCustomUrl();
            }
          }}
        />
        <button
          type="button"
          className={styles.customBtn}
          aria-label="Enviar GIF por link"
          disabled={!customUrl.trim()}
          onClick={submitCustomUrl}
        >
          <Send size={13} />
        </button>
      </div>
      {urlError ? <div className={styles.error}>{urlError}</div> : null}
    </div>
  );
}

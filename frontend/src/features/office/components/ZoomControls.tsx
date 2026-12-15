import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/ui/Icon';
import { Tip } from '@/shared/ui/Tip';

import styles from './ZoomControls.module.css';

/** Cápsula vertical flutuante Liquid Glass: aproximar/afastar zoom + botão `?` de ajuda. */
export function ZoomControls({
  canZoomIn,
  canZoomOut,
  onZoomIn,
  onZoomOut,
  onOpenHelp,
  belowMeetPill = false,
}: {
  canZoomIn: boolean;
  canZoomOut: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onOpenHelp?: () => void;
  belowMeetPill?: boolean;
}) {
  const { t } = useI18n();

  return (
    <div
      className={`${styles.stack} ${belowMeetPill ? styles.stackBelowMeet : ''}`}
    >
      <div className={styles.container}>
        <button
          type="button"
          aria-label={t('zoom.in')}
          disabled={!canZoomIn}
          onClick={onZoomIn}
          className={styles.button}
        >
          <Icon name="plus" size={17} color="currentColor" />
        </button>
        <button
          type="button"
          aria-label={t('zoom.out')}
          disabled={!canZoomOut}
          onClick={onZoomOut}
          className={styles.button}
        >
          <Icon name="minus" size={17} color="currentColor" />
        </button>
      </div>

      {onOpenHelp ? (
        <>
          <div className={styles.divider} aria-hidden="true" />
          <Tip label={t('help.button')} placement="top-end">
            <button
              type="button"
              aria-label={t('help.button')}
              onClick={onOpenHelp}
              className={styles.helpButton}
            >
              ?
            </button>
          </Tip>
        </>
      ) : null}
    </div>
  );
}

import React, { useState } from 'react';
import { Check, History, Keyboard, Palette, Settings, Sparkles, X } from 'lucide-react';
import { APP_THEMES, AppTheme, ThemeId } from '../utils/themes';
import { StartupBehavior } from '../types/editor';

interface SettingsModalProps {
  currentTheme: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
  startupBehavior: StartupBehavior;
  onChangeStartupBehavior: (next: StartupBehavior) => void;
  appVersion: string;
  onClose: () => void;
}

const ThemeMiniPreview: React.FC<{ theme: AppTheme; active: boolean }> = ({ theme, active }) => {
  const p = theme.preview;
  return (
    <div
      style={{
        width: '100%',
        height: 76,
        borderRadius: theme.id === 'premiere' ? 3 : 6,
        background: p.bg,
        border: `1px solid ${active ? p.accent : p.border}`,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
      }}
    >
      {/* Mini TopBar */}
      <div
        style={{
          height: 12,
          background: p.panel,
          borderBottom: `1px solid ${p.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 6px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          <span style={{ width: 6, height: 6, borderRadius: 2, background: p.accent }} />
          <span style={{ width: 22, height: 3, borderRadius: 2, background: p.text, opacity: 0.65 }} />
        </div>
        <span
          style={{
            width: 18,
            height: 6,
            borderRadius: theme.id === 'capcut' ? 99 : theme.id === 'premiere' ? 1 : 3,
            background: p.accent,
          }}
        />
      </div>

      {/* Mini Workspace Body */}
      <div style={{ flex: 1, display: 'flex', gap: 2, padding: 3, minHeight: 0 }}>
        {/* Left Sidebar */}
        <div
          style={{
            width: '24%',
            background: p.panel,
            borderRadius: 2,
            border: `1px solid ${p.border}`,
            padding: 3,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <span style={{ height: 5, borderRadius: 1, background: p.elevated }} />
          <span style={{ height: 5, borderRadius: 1, background: p.accent, opacity: 0.45 }} />
          <span style={{ height: 5, borderRadius: 1, background: p.elevated }} />
        </div>

        {/* Center Preview Stage */}
        <div
          style={{
            flex: 1,
            background: p.bg,
            borderRadius: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: '58%',
              height: '72%',
              background: p.elevated,
              border: `1px solid ${p.border}`,
              borderRadius: 2,
              position: 'relative',
            }}
          >
            <span
              style={{
                position: 'absolute',
                bottom: 3,
                left: '20%',
                right: '20%',
                height: 3,
                borderRadius: 2,
                background: p.accent,
              }}
            />
          </div>
        </div>

        {/* Right Inspector */}
        <div
          style={{
            width: '22%',
            background: p.panel,
            borderRadius: 2,
            border: `1px solid ${p.border}`,
            padding: 3,
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
          }}
        >
          <span style={{ height: 3, width: '75%', borderRadius: 1, background: p.text, opacity: 0.35 }} />
          <span style={{ height: 3, width: '100%', borderRadius: 1, background: p.accent, opacity: 0.7 }} />
          <span style={{ height: 3, width: '60%', borderRadius: 1, background: p.secondary, opacity: 0.6 }} />
        </div>
      </div>

      {/* Mini Timeline */}
      <div
        style={{
          height: 18,
          background: p.panel,
          borderTop: `1px solid ${p.border}`,
          padding: '2px 4px',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
        }}
      >
        <div style={{ display: 'flex', gap: 2 }}>
          <span style={{ width: '40%', height: 5, borderRadius: 1, background: p.accent, opacity: 0.75 }} />
          <span style={{ width: '28%', height: 5, borderRadius: 1, background: p.secondary, opacity: 0.65 }} />
        </div>
        <div style={{ display: 'flex', gap: 2 }}>
          <span style={{ width: '58%', height: 4, borderRadius: 1, background: '#10b981', opacity: 0.6 }} />
          <span style={{ width: '24%', height: 4, borderRadius: 1, background: p.elevated }} />
        </div>
      </div>

      {active && (
        <div
          style={{
            position: 'absolute',
            top: 4,
            right: 4,
            width: 17,
            height: 17,
            borderRadius: '50%',
            background: p.accent,
            color: theme.vars['--accent-text'] || '#000',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 2px 6px rgba(0,0,0,0.45)',
          }}
        >
          <Check size={11} strokeWidth={3} />
        </div>
      )}
    </div>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  currentTheme,
  onSelectTheme,
  startupBehavior,
  onChangeStartupBehavior,
  appVersion,
  onClose,
}) => {
  const [tab, setTab] = useState<'themes' | 'general'>('themes');

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.58)',
        backdropFilter: 'blur(4px)',
        zIndex: 5500,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 680,
          maxWidth: '96vw',
          maxHeight: '88vh',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--radius-card)',
          boxShadow: 'var(--shadow-modal)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '13px 16px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-topbar)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 'var(--radius-ctrl)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent)',
              }}
            >
              <Settings size={15} />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>Ayarlar & Temalar</div>
              <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                CutForge Studio v{appVersion} • Görünüm ve editör tercihleri
              </div>
            </div>
          </div>
          <button className="btn-icon" title="Kapat (Esc)" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '10px 16px 0',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-panel)',
          }}
        >
          {[
            { id: 'themes' as const, label: 'Görünüm & Temalar', icon: <Palette size={13} /> },
            { id: 'general' as const, label: 'Genel & Kısayollar', icon: <History size={13} /> },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 12px',
                  fontSize: 11.5,
                  fontWeight: active ? 700 : 500,
                  border: 'none',
                  borderBottom: active ? '2px solid var(--accent)' : '2px solid transparent',
                  background: 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  marginBottom: -1,
                }}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div style={{ padding: 16, overflowY: 'auto', flex: 1 }}>
          {tab === 'themes' && (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>Arayüz Teması</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    Seçtiğiniz tema anında uygulanır ve otomatik kaydedilir. Standart görünüm varsayılan olarak korunur.
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: 'var(--accent)',
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--accent-border)',
                    padding: '2px 8px',
                    borderRadius: 999,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Sparkles size={10} /> {APP_THEMES.length} Tema
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 10,
                }}
              >
                {APP_THEMES.map((theme) => {
                  const active = currentTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => onSelectTheme(theme.id)}
                      style={{
                        textAlign: 'left',
                        padding: 8,
                        borderRadius: 'var(--radius-card)',
                        border: active
                          ? '1.5px solid var(--accent)'
                          : '1px solid var(--border-subtle)',
                        background: active ? 'var(--accent-soft)' : 'var(--bg-panel-elevated)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                        transition: 'border-color 0.14s, background 0.14s, transform 0.1s',
                      }}
                    >
                      <ThemeMiniPreview theme={theme} active={active} />
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {theme.name}
                        </span>
                        <span
                          style={{
                            fontSize: 9,
                            fontWeight: 700,
                            padding: '1px 5px',
                            borderRadius: 4,
                            background: active ? 'var(--accent)' : 'var(--bg-hover)',
                            color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                            flexShrink: 0,
                          }}
                        >
                          {theme.tag}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 10,
                          lineHeight: 1.35,
                          color: 'var(--text-secondary)',
                          minHeight: 27,
                        }}
                      >
                        {theme.subtitle}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {[theme.preview.bg, theme.preview.panel, theme.preview.accent, theme.preview.secondary].map(
                          (swatch, i) => (
                            <span
                              key={i}
                              style={{
                                width: 12,
                                height: 12,
                                borderRadius: '50%',
                                background: swatch,
                                border: '1px solid rgba(128,128,128,0.35)',
                              }}
                            />
                          )
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'general' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="panel-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12, marginBottom: 6 }}>
                  <History size={13} color="var(--accent)" />
                  Açılış Davranışı
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10 }}>
                  CutForge Studio açıldığında son çalıştığınız projeye nasıl devam edileceğini seçin.
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[
                    { id: 'ask' as StartupBehavior, title: 'Her zaman sor', desc: 'Açılışta kurtarma penceresi göster' },
                    {
                      id: 'auto_resume' as StartupBehavior,
                      title: 'Otomatik devam et',
                      desc: 'Son projeyi doğrudan aç',
                    },
                  ].map((opt) => {
                    const active = startupBehavior === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeStartupBehavior(opt.id)}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          padding: '9px 11px',
                          borderRadius: 'var(--radius-ctrl)',
                          border: active ? '1.5px solid var(--accent)' : '1px solid var(--border-strong)',
                          background: active ? 'var(--accent-soft)' : 'var(--bg-input)',
                          color: 'var(--text-primary)',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: active ? 'var(--accent)' : 'var(--text-primary)' }}>
                          {opt.title}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--text-secondary)', marginTop: 2 }}>{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="panel-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12, marginBottom: 8 }}>
                  <Keyboard size={13} color="var(--accent)" />
                  Önemli Kısayollar
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: '6px 14px',
                    fontSize: 11,
                  }}
                >
                  {[
                    ['Space', 'Oynat / Duraklat'],
                    ['Ctrl + B', 'Klibi İkiye Böl'],
                    ['Ctrl + Z / Y', 'Geri Al / Yinele'],
                    ['Ctrl + S', 'Projeyi Kaydet (.cforge)'],
                    ['Ctrl + Shift + S', 'Kareyi Kaydet (PNG/JPEG)'],
                    ['Ctrl + Shift + C', 'Kareyi Panoya Kopyala'],
                    ['Q / W', 'Başından / Sonundan Kırp'],
                    ['← / →', '1 Kare Geri / İleri'],
                  ].map(([k, desc]) => (
                    <div
                      key={k}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '3px 0',
                        borderBottom: '1px solid var(--border-subtle)',
                      }}
                    >
                      <span style={{ color: 'var(--text-secondary)' }}>{desc}</span>
                      <code
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: 4,
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {k}
                      </code>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 16px',
            borderTop: '1px solid var(--border-subtle)',
            background: 'var(--bg-topbar)',
          }}
        >
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Aktif tema:{' '}
            <strong style={{ color: 'var(--accent)' }}>
              {APP_THEMES.find((t) => t.id === currentTheme)?.name || 'Standart'}
            </strong>
          </span>
          <button className="btn-primary" type="button" onClick={onClose}>
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
};

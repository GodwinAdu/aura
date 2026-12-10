'use client';

import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';

// ─── Button ────────────────────────────────────────────

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ComponentPropsWithoutRef<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 hover:from-violet-500 hover:to-purple-500 active:shadow-violet-500/20',
  secondary: 'bg-[var(--muted)] text-[var(--foreground)] border border-[var(--border)] hover:bg-[var(--accent)] hover:border-[var(--muted-foreground)]/30',
  ghost: 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50',
  danger: 'bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500/20 hover:border-red-500/40',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs rounded-lg',
  md: 'px-4 py-2 text-sm rounded-xl',
  lg: 'px-6 py-3 text-base rounded-xl',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, icon, children, className = '', disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={`
          inline-flex items-center justify-center gap-2
          font-medium transition-all duration-200
          disabled:opacity-50 disabled:cursor-not-allowed
          focus-ring interactive
          ${buttonVariants[variant]}
          ${buttonSizes[size]}
          ${className}
        `}
        {...props}
      >
        {loading ? (
          <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
        ) : icon ? (
          <span className="shrink-0">{icon}</span>
        ) : null}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

// ─── Input ─────────────────────────────────────────────

interface InputProps extends ComponentPropsWithoutRef<'input'> {
  icon?: ReactNode;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ icon, error, className = '', ...props }, ref) => {
    return (
      <div className="relative">
        {icon && (
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]">
            {icon}
          </span>
        )}
        <input
          ref={ref}
          className={`
            w-full rounded-xl border border-[var(--border)]
            bg-[var(--muted)]/30 
            px-4 py-3 text-sm
            outline-none placeholder:text-[var(--muted-foreground)]
            transition-all duration-200
            focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10
            focus:bg-[var(--background)]
            disabled:opacity-50 disabled:cursor-not-allowed
            ${icon ? 'pl-10' : ''}
            ${error ? 'border-red-500/50 focus:border-red-500 focus:ring-red-500/10' : ''}
            ${className}
          `}
          {...props}
        />
        {error && (
          <p className="mt-1.5 text-xs text-red-500">{error}</p>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';

// ─── Card ──────────────────────────────────────────────

interface CardProps extends ComponentPropsWithoutRef<'div'> {
  variant?: 'default' | 'elevated' | 'gradient';
  hover?: boolean;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ variant = 'default', hover = false, className = '', children, ...props }, ref) => {
    const variants = {
      default: 'bg-[var(--background)] border border-[var(--border)]',
      elevated: 'bg-[var(--background)] border border-[var(--border)] shadow-lg',
      gradient: 'border-gradient',
    };

    return (
      <div
        ref={ref}
        className={`
          rounded-2xl overflow-hidden
          ${variants[variant]}
          ${hover ? 'card-hover cursor-pointer' : ''}
          ${className}
        `}
        {...props}
      >
        {children}
      </div>
    );
  }
);
Card.displayName = 'Card';

// ─── Toggle ────────────────────────────────────────────

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  /** What it turns on or off, for screen readers */
  label?: string;
}

export function Toggle({ checked, onChange, disabled, size = 'md', label }: ToggleProps) {
  const sizes = {
    sm: { track: 'w-8 h-4', thumb: 'w-3 h-3', translate: 'translate-x-4' },
    md: { track: 'w-11 h-6', thumb: 'w-5 h-5', translate: 'translate-x-5' },
  };
  const s = sizes[size];

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`
        relative inline-flex shrink-0 ${s.track} rounded-full
        transition-colors duration-200 ease-in-out
        focus-ring disabled:opacity-50 disabled:cursor-not-allowed
        ${checked 
          ? 'bg-gradient-to-r from-violet-600 to-purple-600' 
          : 'bg-[var(--border)]'
        }
      `}
    >
      <span
        className={`
          pointer-events-none inline-block ${s.thumb} rounded-full
          bg-white shadow-md transform ring-0
          transition-transform duration-200 ease-in-out
          ${checked ? s.translate : 'translate-x-0.5'}
        `}
        style={{ marginTop: size === 'md' ? '2px' : '2px' }}
      />
    </button>
  );
}

// ─── Badge ─────────────────────────────────────────────

type BadgeVariant = 'default' | 'success' | 'warning' | 'error' | 'info';

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const badgeVariants: Record<BadgeVariant, string> = {
  default: 'bg-[var(--muted)] text-[var(--muted-foreground)]',
  success: 'bg-emerald-500/10 text-emerald-500',
  warning: 'bg-amber-500/10 text-amber-500',
  error: 'bg-red-500/10 text-red-500',
  info: 'bg-violet-500/10 text-violet-400',
};

export function Badge({ variant = 'default', children, className = '' }: BadgeProps) {
  return (
    <span className={`
      inline-flex items-center px-2 py-0.5 
      text-[10px] font-medium rounded-full
      ${badgeVariants[variant]}
      ${className}
    `}>
      {children}
    </span>
  );
}

// ─── Avatar ────────────────────────────────────────────

interface AvatarProps {
  src?: string;
  fallback?: string;
  size?: 'sm' | 'md' | 'lg';
  gradient?: boolean;
}

export function Avatar({ src, fallback = 'U', size = 'md', gradient = false }: AvatarProps) {
  const sizes = {
    sm: 'w-6 h-6 text-[9px]',
    md: 'w-8 h-8 text-xs',
    lg: 'w-12 h-12 text-sm',
  };

  if (gradient) {
    return (
      <div className={`${sizes[size]} rounded-full bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center shadow-md`}>
        {src ? (
          <img src={src} alt="" className="w-full h-full rounded-full object-cover" />
        ) : (
          <span className="text-white font-bold">{fallback}</span>
        )}
      </div>
    );
  }

  return (
    <div className={`${sizes[size]} rounded-full bg-gradient-to-br from-orange-400 to-pink-500 flex items-center justify-center`}>
      {src ? (
        <img src={src} alt="" className="w-full h-full rounded-full object-cover" />
      ) : (
        <span className="text-white font-bold">{fallback}</span>
      )}
    </div>
  );
}

// ─── Skeleton ──────────────────────────────────────────

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div className={`animate-shimmer rounded-lg ${className}`} />
  );
}

// ─── Empty State ───────────────────────────────────────

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4">
      {icon && (
        <div className="mb-4 text-4xl">{icon}</div>
      )}
      <h3 className="text-lg font-semibold mb-1">{title}</h3>
      {description && (
        <p className="text-sm text-[var(--muted-foreground)] max-w-sm mb-4">{description}</p>
      )}
      {action}
    </div>
  );
}

// ─── Modal ─────────────────────────────────────────────

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

export function Modal({ open, onClose, title, children }: ModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      />
      
      {/* Modal content */}
      <div className="relative w-full max-w-md bg-[var(--background)] border border-[var(--border)] rounded-2xl shadow-2xl animate-scale-in">
        {title && (
          <div className="px-5 py-4 border-b border-[var(--border)]">
            <h2 className="text-lg font-semibold">{title}</h2>
          </div>
        )}
        <div className="p-5">
          {children}
        </div>
      </div>
    </div>
  );
}

// ─── Typing Indicator ──────────────────────────────────

export function TypingIndicator() {
  return (
    <div className="flex items-center gap-1 px-1">
      <span className="w-2 h-2 rounded-full bg-[var(--muted-foreground)]/60 typing-dot" />
      <span className="w-2 h-2 rounded-full bg-[var(--muted-foreground)]/60 typing-dot" />
      <span className="w-2 h-2 rounded-full bg-[var(--muted-foreground)]/60 typing-dot" />
    </div>
  );
}

// ─── Progress Bar ──────────────────────────────────────

interface ProgressProps {
  value: number;
  max?: number;
  className?: string;
}

export function Progress({ value, max = 100, className = '' }: ProgressProps) {
  const percentage = Math.min(100, Math.max(0, (value / max) * 100));
  
  return (
    <div className={`h-2 rounded-full bg-[var(--muted)] overflow-hidden ${className}`}>
      <div 
        className="h-full bg-gradient-to-r from-violet-600 to-purple-600 transition-all duration-500 ease-out"
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

// ─── Dropdown Menu ─────────────────────────────────────

interface DropdownProps {
  trigger: ReactNode;
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  align?: 'left' | 'right' | 'center';
}

export function Dropdown({ trigger, children, open, onOpenChange, align = 'right' }: DropdownProps) {
  const alignClasses = {
    left: 'left-0',
    right: 'right-0',
    center: 'left-1/2 -translate-x-1/2',
  };

  return (
    <div className="relative">
      <div onClick={() => onOpenChange(!open)}>
        {trigger}
      </div>
      {open && (
        <>
          <div 
            className="fixed inset-0 z-40" 
            onClick={() => onOpenChange(false)} 
          />
          <div className={`
            absolute z-50 mt-1 ${alignClasses[align]}
            min-w-[160px] py-1
            bg-[var(--background)] border border-[var(--border)]
            rounded-xl shadow-xl
            animate-scale-in origin-top-right
          `}>
            {children}
          </div>
        </>
      )}
    </div>
  );
}

interface DropdownItemProps extends ComponentPropsWithoutRef<'button'> {
  icon?: ReactNode;
  variant?: 'default' | 'danger';
}

export function DropdownItem({ icon, variant = 'default', children, className = '', ...props }: DropdownItemProps) {
  return (
    <button
      className={`
        w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left
        transition-colors duration-150
        ${variant === 'danger' 
          ? 'text-red-500 hover:bg-red-500/10' 
          : 'text-[var(--foreground)] hover:bg-[var(--muted)]/70'
        }
        ${className}
      `}
      {...props}
    >
      {icon && <span className="shrink-0 opacity-70">{icon}</span>}
      {children}
    </button>
  );
}

export function DropdownDivider() {
  return <div className="my-1 border-t border-[var(--border)]" />;
}

// ─── Tooltip ───────────────────────────────────────────

interface TooltipProps {
  content: string;
  children: ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
}

export function Tooltip({ content, children, position = 'top' }: TooltipProps) {
  const positions = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  };

  return (
    <div className="relative group">
      {children}
      <div className={`
        absolute ${positions[position]}
        px-2 py-1 text-[11px] font-medium
        bg-[var(--foreground)] text-[var(--background)]
        rounded-lg whitespace-nowrap
        opacity-0 group-hover:opacity-100
        pointer-events-none
        transition-opacity duration-200
        z-50
      `}>
        {content}
      </div>
    </div>
  );
}

// ─── Icon Button ───────────────────────────────────────

interface IconButtonProps extends ComponentPropsWithoutRef<'button'> {
  icon: ReactNode;
  label: string;
  size?: 'sm' | 'md';
  variant?: 'ghost' | 'muted';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, label, size = 'md', variant = 'ghost', className = '', ...props }, ref) => {
    const sizes = {
      sm: 'w-7 h-7',
      md: 'w-8 h-8',
    };

    const variants = {
      ghost: 'hover:bg-[var(--muted)]/70 text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
      muted: 'bg-[var(--muted)]/50 hover:bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
    };

    return (
      <Tooltip content={label}>
        <button
          ref={ref}
          aria-label={label}
          className={`
            ${sizes[size]} rounded-lg
            flex items-center justify-center
            transition-all duration-150
            disabled:opacity-40 disabled:cursor-not-allowed
            ${variants[variant]}
            ${className}
          `}
          {...props}
        >
          {icon}
        </button>
      </Tooltip>
    );
  }
);
IconButton.displayName = 'IconButton';

// ─── Voice Recording Indicator ─────────────────────────

export function VoiceRecordingIndicator({ duration }: { duration: number }) {
  const minutes = Math.floor(duration / 60);
  const seconds = duration % 60;
  
  return (
    <div className="flex items-center gap-3 px-4 py-2 bg-red-500/10 border border-red-500/20 rounded-xl">
      <span className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
      <span className="text-sm font-medium text-red-500">
        {minutes.toString().padStart(2, '0')}:{seconds.toString().padStart(2, '0')}
      </span>
    </div>
  );
}

// ─── Toast ─────────────────────────────────────────────

interface ToastProps {
  message: string;
  type?: 'success' | 'error' | 'info';
  visible: boolean;
}

export function Toast({ message, type = 'info', visible }: ToastProps) {
  if (!visible) return null;

  const typeStyles = {
    success: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500',
    error: 'bg-red-500/10 border-red-500/30 text-red-500',
    info: 'bg-violet-500/10 border-violet-500/30 text-violet-400',
  };

  return (
    <div className={`
      fixed bottom-20 left-1/2 -translate-x-1/2 z-50
      px-4 py-2.5 rounded-xl border
      text-sm font-medium
      animate-slide-up
      ${typeStyles[type]}
    `}>
      {message}
    </div>
  );
}

// ─── Search Input ──────────────────────────────────────

interface SearchInputProps extends ComponentPropsWithoutRef<'input'> {
  onClear?: () => void;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  ({ onClear, value, className = '', ...props }, ref) => {
    return (
      <div className="relative">
        <svg 
          className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--muted-foreground)]" 
          viewBox="0 0 24 24" 
          fill="none"
        >
          <circle cx="11" cy="11" r="8" stroke="currentColor" strokeWidth="1.75" />
          <path d="M21 21L16.65 16.65" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
        <input
          ref={ref}
          value={value}
          className={`
            w-full rounded-xl border border-[var(--border)]
            bg-[var(--muted)]/30 
            pl-10 pr-8 py-2.5 text-sm
            outline-none placeholder:text-[var(--muted-foreground)]
            transition-all duration-200
            focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10
            ${className}
          `}
          {...props}
        />
        {value && onClear && (
          <button
            onClick={onClear}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md hover:bg-[var(--muted)] transition-colors"
          >
            <svg className="w-3.5 h-3.5 text-[var(--muted-foreground)]" viewBox="0 0 24 24" fill="none">
              <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
    );
  }
);
SearchInput.displayName = 'SearchInput';

// ─── File Preview ──────────────────────────────────────

interface FilePreviewProps {
  file: { name: string; type: string; url?: string; size?: number };
  onRemove?: () => void;
}

export function FilePreview({ file, onRemove }: FilePreviewProps) {
  const isImage = file.type.startsWith('image/');
  const formatSize = (bytes?: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="relative group inline-flex items-center gap-2 p-2 pr-3 rounded-xl bg-[var(--muted)]/50 border border-[var(--border)]">
      {isImage && file.url ? (
        <img src={file.url} alt={file.name} className="w-10 h-10 rounded-lg object-cover" />
      ) : (
        <div className="w-10 h-10 rounded-lg bg-violet-500/10 flex items-center justify-center">
          <svg className="w-5 h-5 text-violet-500" viewBox="0 0 24 24" fill="none">
            <path d="M14 2H6C5.46957 2 4.96086 2.21071 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8L14 2Z" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M14 2V8H20" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
      )}
      <div className="min-w-0">
        <p className="text-xs font-medium truncate max-w-[120px]">{file.name}</p>
        {file.size && <p className="text-[10px] text-[var(--muted-foreground)]">{formatSize(file.size)}</p>}
      </div>
      {onRemove && (
        <button
          onClick={onRemove}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[var(--background)] border border-[var(--border)] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none">
            <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </div>
  );
}

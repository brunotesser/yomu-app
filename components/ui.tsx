'use client';
import { ReactNode } from 'react';

export function Button({
  children, onClick, variant = 'primary', size = 'md', disabled, className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  className?: string;
}) {
  const base = 'inline-flex items-center justify-center rounded-lg font-medium transition-colors focus:outline-none disabled:opacity-40';
  const variants = {
    primary: 'bg-stone-800 dark:bg-stone-200 text-white dark:text-stone-900 hover:bg-stone-700 dark:hover:bg-stone-300',
    ghost: 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800',
    danger: 'bg-red-600 text-white hover:bg-red-700',
  };
  const sizes = { sm: 'px-2 py-1 text-sm gap-1', md: 'px-4 py-2 gap-2', lg: 'px-6 py-3 text-lg gap-2' };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Badge({ children, color = 'stone' }: { children: ReactNode; color?: string }) {
  const colors: Record<string, string> = {
    stone: 'bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300',
    blue: 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300',
    green: 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300',
    amber: 'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300',
    purple: 'bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${colors[color] ?? colors.stone}`}>
      {children}
    </span>
  );
}

export function Modal({ open, onClose, children, title }: {
  open: boolean; onClose: () => void; children: ReactNode; title?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-2xl sm:rounded-2xl shadow-2xl animate-slide-up max-h-[90vh] overflow-y-auto">
        {title && (
          <div className="flex items-center justify-between p-4 border-b border-stone-200 dark:border-stone-700">
            <h2 className="font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
            <button onClick={onClose} className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 text-2xl leading-none">&times;</button>
          </div>
        )}
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center p-8">
      <div className="w-8 h-8 border-4 border-stone-300 dark:border-stone-600 border-t-stone-700 dark:border-t-stone-300 rounded-full animate-spin" />
    </div>
  );
}

export function FamiliarityDot({ level }: { level: 0 | 1 | 2 | 3 }) {
  const colors = ['bg-stone-300 dark:bg-stone-600', 'bg-blue-400', 'bg-amber-400', 'bg-green-500'];
  return <span className={`inline-block w-2 h-2 rounded-full ${colors[level]}`} />;
}

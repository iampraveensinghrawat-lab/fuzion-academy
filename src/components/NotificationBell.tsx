'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useAppStore, NotificationItem } from '@/lib/store';
import { useAuthStore } from '@/lib/authStore';
import {
  Bell,
  CheckCheck,
  Globe,
  Building2,
  Sparkles,
  Plus,
  Trash2,
  Clock,
  X,
  Phone,
} from 'lucide-react';
import toast from 'react-hot-toast';

export default function NotificationBell() {
  const {
    notifications = [],
    addNotification,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    currentRole,
  } = useAppStore();
  const { currentUser } = useAuthStore();

  const [isOpen, setIsOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'online' | 'offline'>('all');
  const [showPostForm, setShowPostForm] = useState(false);

  // New notification form state
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'online' | 'offline' | 'hybrid'>('online');
  const [timing, setTiming] = useState('');
  const [message, setMessage] = useState('');

  const dropdownRef = useRef<HTMLDivElement>(null);

  const isStaff =
    currentRole === 'teacher' ||
    currentRole === 'admin' ||
    currentUser?.role === 'teacher' ||
    currentUser?.role === 'admin';

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const filteredNotifications = notifications.filter((n) => {
    if (filterMode === 'all') return true;
    if (filterMode === 'online') return n.mode === 'online' || n.mode === 'hybrid';
    if (filterMode === 'offline') return n.mode === 'offline' || n.mode === 'hybrid';
    return true;
  });

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      toast.error('Please enter both a title and update message.');
      return;
    }

    addNotification({
      title: title.trim(),
      message: message.trim(),
      mode,
      timing: timing.trim() || undefined,
    });

    toast.success('Batch update published to notifications!');
    setTitle('');
    setTiming('');
    setMessage('');
    setShowPostForm(false);
  };

  const getModeBadge = (itemMode: NotificationItem['mode']) => {
    if (itemMode === 'online') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
          <Globe className="w-3 h-3" />
          Online Batch
        </span>
      );
    }
    if (itemMode === 'offline') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">
          <Building2 className="w-3 h-3" />
          Offline Batch
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700">
        <Sparkles className="w-3 h-3" />
        Online + Offline
      </span>
    );
  };

  return (
    <div className="relative ml-1" ref={dropdownRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Notifications and Batch Updates"
        aria-expanded={isOpen}
        className={`relative p-2 rounded-xl transition-colors ${
          isOpen
            ? 'bg-indigo-600 text-white shadow-sm'
            : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100'
        }`}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Notifications Dropdown Panel */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-[340px] sm:w-[400px] bg-white rounded-2xl shadow-2xl border border-indigo-100 overflow-hidden z-50 animate-fade-in">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#1a2b6b] to-indigo-700 text-white px-4 py-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-pink-300" />
                <span>Latest Batch &amp; Academy Updates</span>
              </h3>
              <p className="text-[11px] text-indigo-200">
                {unreadCount > 0
                  ? `${unreadCount} unread online/offline announcement${unreadCount > 1 ? 's' : ''}`
                  : 'All caught up!'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    markAllNotificationsRead();
                    toast.success('All notifications marked as read');
                  }}
                  className="text-[11px] bg-white/15 hover:bg-white/25 px-2 py-1 rounded-lg font-semibold flex items-center gap-1 transition-colors"
                  title="Mark all as read"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark read</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 hover:bg-white/15 rounded-lg text-indigo-200 hover:text-white transition-colors"
                aria-label="Close notifications"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filter Tabs + Staff Post Button */}
          <div className="px-3 py-2 bg-slate-50 border-b border-gray-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {(['all', 'online', 'offline'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterMode(tab)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition-colors ${
                    filterMode === tab
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-gray-600 hover:bg-white hover:text-indigo-600'
                  }`}
                >
                  {tab === 'all' ? 'All Updates' : tab === 'online' ? '🌐 Online' : '🏫 Offline'}
                </button>
              ))}
            </div>

            {isStaff && (
              <button
                type="button"
                onClick={() => setShowPostForm((prev) => !prev)}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>{showPostForm ? 'Cancel' : 'New Batch'}</span>
              </button>
            )}
          </div>

          {/* Staff: Post New Online/Offline Batch Update Form */}
          {isStaff && showPostForm && (
            <form
              onSubmit={handlePublish}
              className="p-3.5 bg-indigo-50/70 border-b border-indigo-100 space-y-2.5"
            >
              <div className="text-xs font-bold text-indigo-900">
                Publish New Batch / Academy Update
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title (e.g., New IELTS Evening Batch)"
                className="w-full px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'online' | 'offline' | 'hybrid')}
                  className="px-2.5 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                >
                  <option value="online">🌐 Online Batch</option>
                  <option value="offline">🏫 Offline Batch</option>
                  <option value="hybrid">⚡ Online + Offline</option>
                </select>
                <input
                  type="text"
                  value={timing}
                  onChange={(e) => setTiming(e.target.value)}
                  placeholder="Timing (e.g., 6 PM IST)"
                  className="px-2.5 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Batch details, starting date, or seat info..."
                rows={2}
                className="w-full px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                required
              />
              <button
                type="submit"
                className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors"
              >
                Publish Notification
              </button>
            </form>
          )}

          {/* Notifications List */}
          <div className="max-h-[340px] overflow-y-auto divide-y divide-gray-100">
            {filteredNotifications.length === 0 ? (
              <div className="py-10 px-4 text-center text-gray-400">
                <Bell className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-xs font-medium">No updates in this category right now.</p>
              </div>
            ) : (
              filteredNotifications.map((item) => (
                <div
                  key={item.id}
                  onClick={() => !item.read && markNotificationRead(item.id)}
                  className={`p-3.5 transition-colors cursor-pointer relative group ${
                    item.read
                      ? 'bg-white hover:bg-slate-50'
                      : 'bg-indigo-50/40 hover:bg-indigo-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {!item.read && (
                        <span
                          className="w-2 h-2 rounded-full bg-indigo-600 shrink-0"
                          title="Unread"
                        />
                      )}
                      {getModeBadge(item.mode)}
                      <span className="text-[10px] text-gray-400 font-medium">
                        • {item.createdAt}
                      </span>
                    </div>

                    {isStaff && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNotification(item.id);
                          toast.success('Update removed');
                        }}
                        className="p-1 text-gray-300 hover:text-red-500 rounded transition-colors opacity-0 group-hover:opacity-100"
                        title="Delete update"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <h4
                    className={`text-xs font-bold leading-snug mb-1 ${
                      item.read ? 'text-gray-700' : 'text-gray-900'
                    }`}
                  >
                    {item.title}
                  </h4>

                  <p className="text-[11px] text-gray-600 leading-relaxed mb-1.5">
                    {item.message}
                  </p>

                  {item.timing && (
                    <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                      <Clock className="w-3 h-3" />
                      <span>{item.timing}</span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Footer CTA */}
          <div className="px-4 py-2.5 bg-slate-50 border-t border-gray-100 flex items-center justify-between text-[11px]">
            <span className="text-gray-500 font-medium">
              Need batch admission details?
            </span>
            <a
              href="tel:9582774387"
              className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:text-indigo-800"
            >
              <Phone className="w-3 h-3" />
              <span>9582774387</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

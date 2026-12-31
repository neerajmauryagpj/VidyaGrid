import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookMarked, BookOpen, Search, X } from 'lucide-react-native';
import { libraryService, usersService } from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
import type { BookItem } from '@/types/database';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Screen,
  statusTone,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { PersonAvatar, PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { SelectDropdown, type DropdownOption } from '@/components/SelectDropdown';

const PAGE_SIZE = 15;

export default function LibraryScreen() {
  const { profile, hasPermission } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();
  const schoolId = profile?.school_id ?? '';
  const canManage = hasPermission(PERMISSIONS.LIBRARY_MANAGE);

  const [tab, setTab] = useState<'catalog' | 'circulation'>('catalog');
  const [search, setSearch] = useState('');
  const [availFilter, setAvailFilter] = useState<'all' | 'available' | 'out'>('all');
  const [issueFilter, setIssueFilter] = useState<'all' | 'issued' | 'returned' | 'overdue'>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);

  // Add/Edit Book Drawer
  const [bookDrawerOpen, setBookDrawerOpen] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [bookError, setBookError] = useState<string | null>(null);
  const [bookForm, setBookForm] = useState({
    title: '',
    author: '',
    isbn: '',
    category: '',
    shelf_location: '',
    copies: '1',
  });

  // Issue Book Drawer
  const [issueDrawerOpen, setIssueDrawerOpen] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [issueForm, setIssueForm] = useState({
    book_copy_id: '',
    borrower_profile_id: '',
    due_date: todayIsoDate(),
  });

  const [deleteBookTarget, setDeleteBookTarget] = useState<BookItem | null>(null);

  const booksQ = useQuery({
    queryKey: ['books', search],
    queryFn: () => libraryService.getBooks(search),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const copiesQ = useQuery({
    queryKey: ['book-copies-available'],
    queryFn: () => libraryService.getAvailableCopies(),
    enabled: issueDrawerOpen,
    staleTime: 0,
  });
  const usersQ = useQuery({
    queryKey: ['users-borrowers'],
    queryFn: () => usersService.listUsers(),
    enabled: issueDrawerOpen,
    staleTime: 0,
  });
  const issuesQ = useQuery({
    queryKey: ['book-issues'],
    queryFn: () => libraryService.getIssues(),
    enabled: tab === 'circulation',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const copyOptions = useMemo<DropdownOption[]>(
    () =>
      (copiesQ.data ?? []).map((cp) => ({
        id: cp.id,
        label: cp.books?.title ?? 'Book',
        subtitle: cp.books?.author ?? null,
        badge: cp.accession_number,
      })),
    [copiesQ.data]
  );

  const borrowerOptions = useMemo<PersonOption[]>(
    () =>
      (usersQ.data ?? [])
        .filter((u) => u.is_active)
        .map((u) => ({
          id: u.id,
          name: u.full_name,
          subtitle: u.email,
          badge: u.user_roles[0]?.roles?.display_name ?? null,
        })),
    [usersQ.data]
  );

  const filteredBooks = useMemo(() => {
    return (booksQ.data ?? []).filter((b) => {
      if (availFilter === 'available' && b.available_copies <= 0) return false;
      if (availFilter === 'out' && b.available_copies > 0) return false;
      return true;
    });
  }, [booksQ.data, availFilter]);

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (issuesQ.data ?? []).filter((i) => {
      if (issueFilter !== 'all' && i.status !== issueFilter) return false;
      if (!q) return true;
      return (
        (i.book_copies?.books?.title ?? '').toLowerCase().includes(q) ||
        (i.profiles?.full_name ?? '').toLowerCase().includes(q)
      );
    });
  }, [issuesQ.data, issueFilter, search]);

  const refreshLibrary = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['books'] }),
      qc.invalidateQueries({ queryKey: ['book-copies-available'] }),
      qc.invalidateQueries({ queryKey: ['book-issues'] }),
    ]);
  };

  const saveBookMut = useMutation({
    mutationFn: async () => {
      if (!bookForm.title.trim()) throw new Error('Book title is required.');
      if (!bookForm.author.trim()) throw new Error('Author name is required.');
      if (editingBookId) {
        return libraryService.updateBook(editingBookId, {
          title: bookForm.title.trim(),
          author: bookForm.author.trim(),
          isbn: bookForm.isbn.trim() || null,
          category: bookForm.category.trim() || null,
          shelf_location: bookForm.shelf_location.trim() || null,
        });
      }
      if (!schoolId) throw new Error('School context missing.');
      const copies = Number(bookForm.copies || '1');
      if (!Number.isInteger(copies) || copies < 1) throw new Error('Enter at least 1 copy.');
      return libraryService.createBook({
        school_id: schoolId,
        title: bookForm.title.trim(),
        author: bookForm.author.trim(),
        isbn: bookForm.isbn.trim() || null,
        category: bookForm.category.trim() || null,
        shelf_location: bookForm.shelf_location.trim() || null,
        copies,
      });
    },
    onSuccess: async () => {
      const wasEdit = Boolean(editingBookId);
      setBookDrawerOpen(false);
      setEditingBookId(null);
      await refreshLibrary();
      appToast.success(wasEdit ? 'Book updated.' : 'Book and physical copies added.');
    },
    onError: (e) => setBookError(getErrorMessage(e)),
  });

  const issueMut = useMutation({
    mutationFn: async () => {
      if (!issueForm.book_copy_id) throw new Error('Select an available book copy.');
      if (!issueForm.borrower_profile_id) throw new Error('Select a borrower.');
      if (!issueForm.due_date) throw new Error('Select a due date.');
      return libraryService.issueBook(issueForm.book_copy_id, issueForm.borrower_profile_id, issueForm.due_date);
    },
    onSuccess: async () => {
      setIssueDrawerOpen(false);
      await refreshLibrary();
      appToast.success('Book copy issued successfully.');
    },
    onError: (e) => setIssueError(getErrorMessage(e)),
  });

  const returnMut = useMutation({
    mutationFn: (issueId: string) => libraryService.returnBook(issueId),
    onSuccess: async (res) => {
      await refreshLibrary();
      const fine = Number((res as { fine_amount?: number })?.fine_amount ?? 0);
      appToast.success(
        fine > 0 ? `Returned. Overdue fine: INR ${fine}.` : 'Book returned with no fine.',
        'Book Returned'
      );
    },
    onError: (e) => appToast.error(getErrorMessage(e), 'Return Failed'),
  });

  const deleteBookMut = useMutation({
    mutationFn: (id: string) => libraryService.deleteBook(id),
    onSuccess: async () => {
      setDeleteBookTarget(null);
      await refreshLibrary();
      appToast.success('Book deleted.');
    },
    onError: (e) => {
      setDeleteBookTarget(null);
      appToast.error(getErrorMessage(e));
    },
  });

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {(['catalog', 'circulation'] as const).map((t) => {
          const active = tab === t;
          return (
            <TouchableOpacity
              key={t}
              onPress={() => { setTab(t); setSearch(''); setLimit(PAGE_SIZE); }}
              className={`flex-1 items-center rounded-lg py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-xs font-bold capitalize ${active ? 'text-indigo-700' : 'text-slate-600'}`}>{t}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
        <Search size={15} color="#64748B" />
        <TextInput
          placeholder={tab === 'catalog' ? 'Search title, author, or ISBN...' : 'Search book title or borrower...'}
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={(v) => { setSearch(v); setLimit(PAGE_SIZE); }}
          className="ml-2 min-h-[40px] flex-1 text-xs text-slate-900"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
            <X size={15} color="#64748B" />
          </TouchableOpacity>
        ) : null}
      </View>

      {tab === 'catalog' ? (
        <>
          <ModuleTopBar
            title="Book Catalog"
            subtitle={`${filteredBooks.length} title${filteredBooks.length === 1 ? '' : 's'}`}
            actionLabel="Add Book"
            onAction={() => {
              setEditingBookId(null);
              setBookError(null);
              setBookForm({ title: '', author: '', isbn: '', category: '', shelf_location: '', copies: '1' });
              setBookDrawerOpen(true);
            }}
            hideAction={!canManage}
          />
          <View className="mb-3 flex-row gap-1.5">
            {([
              { key: 'all', label: 'All' },
              { key: 'available', label: 'Available' },
              { key: 'out', label: 'All Issued' },
            ] as const).map((f) => (
              <TouchableOpacity
                key={f.key}
                onPress={() => { setAvailFilter(f.key); setLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${availFilter === f.key ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-[11px] font-semibold ${availFilter === f.key ? 'text-white' : 'text-slate-700'}`}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {booksQ.isLoading ? (
            <LoadingState />
          ) : booksQ.error ? (
            <ErrorState message={getErrorMessage(booksQ.error)} onRetry={() => void booksQ.refetch()} />
          ) : filteredBooks.length === 0 ? (
            <EmptyState title="No books in catalog" />
          ) : (
            <>
              {filteredBooks.slice(0, limit).map((b) => (
                <Card key={b.id} className="mb-3">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 flex-row items-center pr-2">
                      <BookOpen size={18} color="#002776" />
                      <View className="ml-2.5 flex-1">
                        <Text className="text-sm font-bold text-slate-900">{b.title}</Text>
                        <Text className="text-[11px] text-slate-500">
                          {b.author}{b.isbn ? ` · ${b.isbn}` : ''}{b.category ? ` · ${b.category}` : ''}
                        </Text>
                      </View>
                    </View>
                    <Badge label={`${b.available_copies}/${b.total_copies} avail`} tone={b.available_copies > 0 ? 'success' : 'danger'} />
                  </View>
                  {canManage ? (
                    <View className="mt-2.5 flex-row justify-end border-t border-slate-100 pt-2">
                      <RowActions
                        onEdit={() => {
                          setEditingBookId(b.id);
                          setBookError(null);
                          setBookForm({
                            title: b.title,
                            author: b.author,
                            isbn: b.isbn ?? '',
                            category: b.category ?? '',
                            shelf_location: '',
                            copies: String(b.total_copies),
                          });
                          setBookDrawerOpen(true);
                        }}
                        onDelete={() => setDeleteBookTarget(b)}
                      />
                    </View>
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(limit, filteredBooks.length)}
                total={filteredBooks.length}
                hasMore={limit < filteredBooks.length}
                onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                label="books"
              />
            </>
          )}
        </>
      ) : (
        <>
          <ModuleTopBar
            title="Circulation"
            subtitle={`${filteredIssues.length} issue record${filteredIssues.length === 1 ? '' : 's'}`}
            actionLabel="Issue Book"
            onAction={() => {
              setIssueError(null);
              const due = new Date();
              due.setDate(due.getDate() + 14);
              const iso = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
              setIssueForm({ book_copy_id: '', borrower_profile_id: '', due_date: iso });
              setIssueDrawerOpen(true);
            }}
            hideAction={!canManage}
          />
          <View className="mb-3 flex-row gap-1.5">
            {(['all', 'issued', 'returned', 'overdue'] as const).map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => { setIssueFilter(st); setLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${issueFilter === st ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-[11px] font-semibold capitalize ${issueFilter === st ? 'text-white' : 'text-slate-700'}`}>{st}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {issuesQ.isLoading ? (
            <LoadingState />
          ) : issuesQ.error ? (
            <ErrorState message={getErrorMessage(issuesQ.error)} onRetry={() => void issuesQ.refetch()} />
          ) : filteredIssues.length === 0 ? (
            <EmptyState title="No circulation records" />
          ) : (
            <>
              {filteredIssues.slice(0, limit).map((i) => (
                <Card key={i.id} className="mb-3">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 flex-row items-center pr-2">
                      <PersonAvatar name={i.profiles?.full_name ?? 'Borrower'} size={36} />
                      <View className="ml-2.5 flex-1">
                        <Text className="text-sm font-bold text-slate-900">{i.book_copies?.books?.title ?? 'Book'}</Text>
                        <Text className="text-[11px] text-slate-500">
                          {i.profiles?.full_name ?? 'Borrower'} · Due {formatDate(i.due_date)}
                        </Text>
                      </View>
                    </View>
                    <Badge label={titleCaseStatus(i.status)} tone={statusTone(i.status)} />
                  </View>
                  {i.status === 'issued' && canManage ? (
                    <View className="mt-2.5 border-t border-slate-100 pt-2">
                      <Button
                        label="Mark Returned"
                        variant="secondary"
                        onPress={() => returnMut.mutate(i.id)}
                        loading={returnMut.isPending}
                        className="min-h-[38px]"
                      />
                    </View>
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(limit, filteredIssues.length)}
                total={filteredIssues.length}
                hasMore={limit < filteredIssues.length}
                onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                label="records"
              />
            </>
          )}
        </>
      )}

      {/* ADD/EDIT BOOK DRAWER */}
      <BottomDrawer
        visible={bookDrawerOpen}
        title={editingBookId ? 'Edit Book' : 'Add New Book'}
        subtitle={editingBookId ? 'Update catalog details' : 'Physical book copies are auto-created with accession numbers'}
        error={bookError}
        onClose={() => { setBookDrawerOpen(false); setEditingBookId(null); }}
        footer={<Button label={editingBookId ? 'Update Book' : 'Add Book'} loading={saveBookMut.isPending} onPress={() => saveBookMut.mutate()} />}
      >
        <FormField label="Book Title *" value={bookForm.title} onChangeText={(v) => setBookForm((f) => ({ ...f, title: v }))} />
        <FormField label="Author *" value={bookForm.author} onChangeText={(v) => setBookForm((f) => ({ ...f, author: v }))} />
        <FormField label="ISBN (Optional)" value={bookForm.isbn} onChangeText={(v) => setBookForm((f) => ({ ...f, isbn: v }))} />
        <FormField label="Category (Optional)" value={bookForm.category} onChangeText={(v) => setBookForm((f) => ({ ...f, category: v }))} placeholder="e.g. Science, Fiction" />
        <FormField label="Shelf Location (Optional)" value={bookForm.shelf_location} onChangeText={(v) => setBookForm((f) => ({ ...f, shelf_location: v }))} placeholder="e.g. Rack A2" />
        {!editingBookId ? (
          <FormField label="Number of Copies *" value={bookForm.copies} onChangeText={(v) => setBookForm((f) => ({ ...f, copies: v }))} keyboardType="number-pad" />
        ) : null}
      </BottomDrawer>

      {/* ISSUE BOOK DRAWER */}
      <BottomDrawer
        visible={issueDrawerOpen}
        title="Issue Book"
        error={issueError}
        onClose={() => setIssueDrawerOpen(false)}
        footer={<Button label="Confirm Issue" loading={issueMut.isPending} onPress={() => issueMut.mutate()} />}
      >
        <SelectDropdown
          label="Available Book Copy *"
          modalTitle="Select Book Copy"
          value={issueForm.book_copy_id}
          onChange={(id) => setIssueForm((f) => ({ ...f, book_copy_id: id }))}
          options={copyOptions}
          placeholder="Select available copy"
          icon={<BookMarked size={15} color="#002776" />}
        />
        <PersonSelectField
          label="Borrower *"
          modalTitle="Select Borrower"
          value={issueForm.borrower_profile_id}
          onChange={(id) => setIssueForm((f) => ({ ...f, borrower_profile_id: id }))}
          options={borrowerOptions}
          placeholder="Select student, teacher, or staff"
        />
        <DatePickerField
          label="Due Date *"
          value={issueForm.due_date}
          onChange={(v) => setIssueForm((f) => ({ ...f, due_date: v }))}
          minimumDate={new Date()}
        />
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(deleteBookTarget)}
        title="Delete Book?"
        message={`Delete "${deleteBookTarget?.title ?? 'this book'}"? Books with linked copies or history cannot be deleted.`}
        confirmLabel="Delete"
        destructive
        loading={deleteBookMut.isPending}
        onCancel={() => setDeleteBookTarget(null)}
        onConfirm={() => deleteBookTarget && deleteBookMut.mutate(deleteBookTarget.id)}
      />
    </Screen>
  );
}

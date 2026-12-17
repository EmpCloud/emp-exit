import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Plus, UserMinus, DoorOpen, ChevronRight, ArrowLeft, ArrowRight, Filter } from "lucide-react";
import { apiGet } from "@/api/client";
import { formatDate, getInitials } from "@/lib/utils";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { Page, PageActions, PageDescription, PageHeader, PageHeaderContent, PageTitle } from "@/components/ui/Page";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Table, TableFooter, TableScroll, TableShell, TableToolbar } from "@/components/ui/Table";
import type { ExitStatus, ExitType } from "@emp-exit/shared";

const STATUS_FILTER_OPTIONS = [
  { value: "", labelKey: "exitList.allStatuses" },
  { value: "active", labelKey: "exitList.activeStatus" },
  { value: "initiated", labelKey: "exitStatuses.initiated" },
  { value: "notice_period", labelKey: "exitStatuses.noticePeriod" },
  { value: "clearance_pending", labelKey: "exitStatuses.clearancePending" },
  { value: "fnf_pending", labelKey: "exitStatuses.fnfPending" },
  { value: "fnf_processed", labelKey: "exitStatuses.fnfProcessed" },
  { value: "completed", labelKey: "exitStatuses.completed" },
  { value: "cancelled", labelKey: "exitStatuses.cancelled" },
] as const;

const STATUS_TONES: Record<string, BadgeTone> = {
  initiated: "info",
  notice_period: "warning",
  clearance_pending: "warning",
  fnf_pending: "brand",
  fnf_processed: "info",
  completed: "success",
  cancelled: "neutral",
};

const STATUS_TRANSLATION_KEYS: Record<ExitStatus, string> = {
  initiated: "exitStatuses.initiated",
  notice_period: "exitStatuses.noticePeriod",
  clearance_pending: "exitStatuses.clearancePending",
  fnf_pending: "exitStatuses.fnfPending",
  fnf_processed: "exitStatuses.fnfProcessed",
  completed: "exitStatuses.completed",
  cancelled: "exitStatuses.cancelled",
};

const TYPE_TRANSLATION_KEYS: Record<ExitType, string> = {
  resignation: "exitTypes.resignation",
  termination: "exitTypes.termination",
  retirement: "exitTypes.retirement",
  end_of_contract: "exitTypes.endOfContract",
  mutual_separation: "exitTypes.mutualSeparation",
  absconding: "exitTypes.absconding",
};

interface ExitListItem {
  id: string;
  status: ExitStatus;
  exit_type: ExitType;
  created_at: string;
  last_working_date: string | null;
  resignation_date: string | null;
  // Always present on the API response (lives directly on exit_requests). We
  // need it for the "deleted employee" fallback when the join into empcloud
  // returns null because the underlying user was hard-deleted.
  employee_id: number;
  employee?: {
    id: number;
    first_name: string;
    last_name: string;
    email: string;
    designation: string | null;
    emp_code: string | null;
  } | null;
}

function EmployeeIdentity({ exit, name }: { exit: ExitListItem; name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-muted/60 text-xs font-semibold text-muted-foreground">
        {getInitials(name)}
      </span>
      <span className="min-w-0">
        <span className="block break-words font-semibold text-foreground group-hover:text-brand-700 dark:group-hover:text-brand-300">{name}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs leading-5 text-muted-foreground">
          {exit.employee?.designation && <span className="min-w-0 max-w-full break-words">{exit.employee.designation}</span>}
          {exit.employee?.emp_code && <span className="min-w-0 max-w-full break-all" translate="no">{exit.employee.emp_code}</span>}
        </span>
      </span>
    </span>
  );
}

function StatusBadge({ status, label }: { status: ExitStatus; label: string }) {
  return (
    <Badge tone={STATUS_TONES[status] || "neutral"} className="rounded-md border-transparent px-2 py-1 text-[0.6875rem] font-medium">
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {label}
    </Badge>
  );
}

function pageFromParam(value: string | null) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function ExitListPage() {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [exits, setExits] = useState<ExitListItem[]>([]);
  const [total, setTotal] = useState(0);
  const page = pageFromParam(searchParams.get("page"));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const requestedStatus = searchParams.get("status") || "";
  const statusFilter = STATUS_FILTER_OPTIONS.some((option) => option.value === requestedStatus) ? requestedStatus : "";

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(false);
      try {
        const params: Record<string, any> = { page, perPage: 20 };
        if (statusFilter) params.status = statusFilter;

        const res = await apiGet<any>("/exits", params);
        if (cancelled) return;

        setExits(res.data?.data ?? []);
        setTotal(res.data?.total ?? 0);
      } catch {
        if (!cancelled) {
          setExits([]);
          setTotal(0);
          setError(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [page, reloadKey, statusFilter]);

  function handleStatusChange(value: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set("status", value);
      else next.delete("status");
      next.delete("page");
      return next;
    });
  }

  function changePage(value: number) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value > 1) next.set("page", String(value));
      else next.delete("page");
      return next;
    });
  }

  const totalPages = Math.ceil(total / 20);
  const locale = i18n.resolvedLanguage || i18n.language;

  const rows = exits.map((exit) => ({
    exit,
    name: [exit.employee?.first_name, exit.employee?.last_name].filter(Boolean).join(" ").trim() || t("exitList.deletedEmployee", { id: exit.employee_id }),
    status: t(STATUS_TRANSLATION_KEYS[exit.status] ?? "common.unknown"),
    type: t(TYPE_TRANSLATION_KEYS[exit.exit_type] ?? "common.unknown"),
    resignationDate: exit.resignation_date ? formatDate(exit.resignation_date, locale) : "—",
    lastWorkingDate: exit.last_working_date ? formatDate(exit.last_working_date, locale) : "—",
    initiated: formatDate(exit.created_at, locale),
  }));
  const numberFormat = new Intl.NumberFormat(locale);

  return (
    <Page>
      <PageHeader className="sm:items-center">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-brand-100 bg-brand-50 text-brand-700 dark:border-brand-900/60 dark:bg-brand-950/40 dark:text-brand-300">
            <DoorOpen aria-hidden="true" className="size-5" />
          </span>
          <PageHeaderContent>
            <PageTitle>{t("exitList.title")}</PageTitle>
            <PageDescription>{t("exitList.subtitle")}</PageDescription>
          </PageHeaderContent>
        </div>
        <PageActions>
          <ButtonLink to="/exits/new" className="border-brand-600 bg-brand-600 text-white hover:border-brand-700 hover:bg-brand-700">
            <Plus aria-hidden="true" className="size-4" />
            {t("exitList.initiateExit")}
          </ButtonLink>
        </PageActions>
      </PageHeader>

      <TableShell className="shadow-none">
        <TableToolbar className="gap-4 px-5 py-4 sm:px-6">
          <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
            <div className="w-full sm:w-60">
              <label htmlFor="exit-status" className="mb-2 flex items-center gap-2 text-xs font-medium text-foreground">
                <Filter className="size-3.5 text-muted-foreground" aria-hidden="true" />
                {t("common.status")}
              </label>
              <Select id="exit-status" name="status" value={statusFilter}
                onChange={(event) => handleStatusChange(event.target.value)}
                aria-label={t("exitList.statusFilterLabel")}
                className="shadow-none dark:border-slate-500">
                {STATUS_FILTER_OPTIONS.map((option) => <option key={option.value} value={option.value}>{t(option.labelKey)}</option>)}
              </Select>
            </div>
            {statusFilter && <Button variant="ghost" onClick={() => handleStatusChange("")} className="text-xs">{t("exitList.clearFilters")}</Button>}
          </div>
          <p className="text-xs text-muted-foreground sm:ms-auto sm:self-end sm:pb-3" role="status" aria-live="polite" aria-atomic="true">
            {loading ? t("common.loading") : error ? t("common.error") : t("exitList.resultCount", { count: total })}
          </p>
        </TableToolbar>

        <div aria-busy={loading}>
          {loading ? (
            <div className="px-5 sm:px-6" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5, 6].map((row) => (
                <div key={row} className="flex items-center gap-3 border-b border-border py-5 last:border-0 motion-safe:animate-pulse">
                  <div className="size-10 shrink-0 rounded-full bg-muted" />
                  <div className="space-y-2"><div className="h-3 w-28 rounded bg-muted sm:w-36" /><div className="h-2 w-20 rounded bg-muted" /></div>
                  <div className="ms-auto hidden h-5 w-24 rounded bg-muted sm:block" />
                </div>
              ))}
            </div>
          ) : error ? (
            <ErrorState title={t("exitList.loadError")} description={t("exitList.loadErrorDescription")}
              action={<Button onClick={() => setReloadKey((value) => value + 1)} variant="secondary">{t("common.retry")}</Button>}
            />
          ) : exits.length === 0 ? (
            <EmptyState title={t("exitList.emptyState")} icon={UserMinus}
              action={statusFilter ? <Button onClick={() => handleStatusChange("")} variant="secondary">{t("exitList.clearFilters")}</Button> :
                <ButtonLink to="/exits/new" variant="secondary"><Plus aria-hidden="true" className="size-4" />{t("exitList.initiateExit")}</ButtonLink>}
            />
          ) : (
            <>
              <TableScroll className="hidden md:block">
                <Table aria-label={t("exitList.tableLabel")} className="min-w-[1000px] table-fixed [&_th]:h-10 [&_th]:px-6 [&_th]:text-[0.6875rem] [&_th]:font-medium [&_th]:normal-case [&_th]:tracking-normal [&_td]:px-6 [&_td]:py-4">
                  <thead>
                    <tr>
                      <th scope="col" className="w-[27%]">{t("exitList.table.employee")}</th>
                      <th scope="col" className="w-[15%]">{t("exitList.table.type")}</th>
                      <th scope="col" className="w-[16%]">{t("exitList.table.status")}</th>
                      <th scope="col" className="w-[14%]">{t("exitList.table.resignationDate")}</th>
                      <th scope="col" className="w-[14%]">{t("exitList.table.lastWorkingDate")}</th>
                      <th scope="col" className="w-[14%]">{t("exitList.table.initiated")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ exit, name, status, type, resignationDate, lastWorkingDate, initiated }) => (
                      <tr key={exit.id}>
                        <td><Link to={`/exits/${exit.id}`} className="group block rounded-md text-sm"><EmployeeIdentity exit={exit} name={name} /></Link></td>
                        <td className="break-words text-muted-foreground">{type}</td>
                        <td><StatusBadge status={exit.status} label={status} /></td>
                        <td className="text-muted-foreground tabular-nums">{resignationDate}</td>
                        <td className="text-muted-foreground tabular-nums">{lastWorkingDate}</td>
                        <td className="text-muted-foreground tabular-nums">{initiated}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
              <ul className="divide-y divide-border md:hidden" aria-label={t("exitList.tableLabel")}>
                {rows.map(({ exit, name, status, type, resignationDate, lastWorkingDate, initiated }) => (
                  <li key={exit.id}>
                    <Link to={`/exits/${exit.id}`} className="group block space-y-4 p-5 transition-colors hover:bg-muted/40 focus-visible:ring-inset">
                      <div className="flex items-center justify-between gap-3">
                        <EmployeeIdentity exit={exit} name={name} />
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <StatusBadge status={exit.status} label={status} />
                        <span className="text-xs text-muted-foreground">{type}</span>
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs leading-5">
                        <div><dt className="text-muted-foreground">{t("exitList.table.resignationDate")}</dt><dd className="tabular-nums text-foreground">{resignationDate}</dd></div>
                        <div><dt className="text-muted-foreground">{t("exitList.table.lastWorkingDate")}</dt><dd className="tabular-nums text-foreground">{lastWorkingDate}</dd></div>
                        <div><dt className="text-muted-foreground">{t("exitList.table.initiated")}</dt><dd className="tabular-nums text-foreground">{initiated}</dd></div>
                      </dl>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {totalPages > 1 && !error && (
          <TableFooter role="navigation" aria-label={t("exitList.pagination.label")} className="px-5 py-4 sm:px-6">
            <p className="text-xs text-muted-foreground tabular-nums">
              {t("exitList.pagination.page", { page: numberFormat.format(page), totalPages: numberFormat.format(totalPages) })}
            </p>
            <div className="flex gap-2">
              <Button onClick={() => changePage(Math.max(1, page - 1))} disabled={page === 1 || loading} variant="secondary" className="min-h-10 px-3 text-xs">
                <ArrowLeft className="size-3.5 rtl:rotate-180" aria-hidden="true" />{t("common.previous")}
              </Button>
              <Button onClick={() => changePage(Math.min(totalPages, page + 1))} disabled={page >= totalPages || loading} variant="secondary" className="min-h-10 px-3 text-xs">
                {t("common.next")}<ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden="true" />
              </Button>
            </div>
          </TableFooter>
        )}
      </TableShell>
    </Page>
  );
}

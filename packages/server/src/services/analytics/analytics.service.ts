// ============================================================================
// ANALYTICS SERVICE
// Provides exit analytics: attrition rate, reason breakdown, dept trends,
// tenure distribution, and rehire pool.
// ============================================================================

import { getDB } from "../../db/adapters";
import { getEmpCloudDB } from "../../db/empcloud";

function mysqlRows<T>(result: any): T[] {
  return Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result;
}

const LOOKUP_BATCH_SIZE = 500;

async function queryInBatches<T>(
  ids: number[],
  query: (batch: number[]) => PromiseLike<T[]>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; start < ids.length; start += LOOKUP_BATCH_SIZE) {
    rows.push(...(await query(ids.slice(start, start + LOOKUP_BATCH_SIZE))));
  }
  return rows;
}

function completeYearsBetween(startValue: string | Date, endValue: string | Date): number {
  const start = new Date(startValue);
  const end = new Date(endValue);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;

  let years = end.getUTCFullYear() - start.getUTCFullYear();
  const anniversaryNotReached =
    end.getUTCMonth() < start.getUTCMonth() ||
    (end.getUTCMonth() === start.getUTCMonth() && end.getUTCDate() < start.getUTCDate());
  if (anniversaryNotReached) years -= 1;
  return Math.max(0, years);
}

/**
 * Get attrition rate — exits per month / avg headcount.
 */
export async function getAttritionRate(orgId: number) {
  const db = getDB();

  const rows = await db.raw<any>(
    `SELECT
       DATE_FORMAT(created_at, '%Y-%m') AS month,
       COUNT(*) AS exit_count
     FROM exit_requests
     WHERE organization_id = ?
       AND status NOT IN ('cancelled')
     GROUP BY DATE_FORMAT(created_at, '%Y-%m')
     ORDER BY month ASC
     LIMIT 24`,
    [orgId],
  );

  // rows comes as [rows, fields] from mysql2
  const data = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
  return data;
}

/**
 * Get reason breakdown — GROUP BY reason_category.
 */
export async function getReasonBreakdown(orgId: number) {
  const db = getDB();

  const rows = await db.raw<any>(
    `SELECT
       reason_category,
       COUNT(*) AS count
     FROM exit_requests
     WHERE organization_id = ?
       AND status NOT IN ('cancelled')
     GROUP BY reason_category
     ORDER BY count DESC`,
    [orgId],
  );

  const data = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
  return data;
}

/**
 * Get department trends — exits per department over time.
 */
export async function getDepartmentTrends(orgId: number) {
  const db = getDB();
  const empDb = getEmpCloudDB();

  const result = await db.raw<any>(
    `SELECT
       er.employee_id,
       DATE_FORMAT(er.created_at, '%Y-%m') AS month,
       COUNT(*) AS exit_count
     FROM exit_requests er
     WHERE er.organization_id = ?
       AND er.status NOT IN ('cancelled')
     GROUP BY er.employee_id, month
     ORDER BY month ASC`,
    [orgId],
  );
  const rows = mysqlRows<{ employee_id: number; month: string; exit_count: number }>(result);
  if (rows.length === 0) return [];

  const employeeIds = [...new Set(rows.map((row) => Number(row.employee_id)))];
  const users = await queryInBatches(employeeIds, (batch) =>
    empDb("users")
      .where({ organization_id: orgId })
      .whereIn("id", batch)
      .select("id", "department_id"),
  );
  const departmentIds = [
    ...new Set(users.map((user: any) => user.department_id).filter((id: unknown) => id != null)),
  ];
  const departments = await queryInBatches(
    departmentIds.map(Number),
    (batch) =>
      empDb("organization_departments")
        .where({ organization_id: orgId })
        .whereIn("id", batch)
        .select("id", "name"),
  );

  const userDepartment = new Map(users.map((user: any) => [Number(user.id), user.department_id]));
  const departmentNames = new Map(
    departments.map((department: any) => [Number(department.id), String(department.name)]),
  );
  const totals = new Map<string, number>();
  for (const row of rows) {
    const departmentId = userDepartment.get(Number(row.employee_id));
    const department = departmentId == null
      ? "Unknown"
      : departmentNames.get(Number(departmentId)) || "Unknown";
    const key = `${department}\u0000${row.month}`;
    totals.set(key, (totals.get(key) || 0) + Number(row.exit_count));
  }

  return Array.from(totals.entries())
    .map(([key, exit_count]) => {
      const [department, month] = key.split("\u0000");
      return { department, month, exit_count };
    })
    .sort((a, b) => a.month.localeCompare(b.month) || b.exit_count - a.exit_count);
}

/**
 * Get tenure distribution — bucket by years of service at exit.
 */
export async function getTenureDistribution(orgId: number) {
  const db = getDB();
  const empDb = getEmpCloudDB();

  const result = await db.raw<any>(
    `SELECT
       er.employee_id,
       COALESCE(er.actual_exit_date, er.last_working_date, er.created_at) AS exit_date
     FROM exit_requests er
     WHERE er.organization_id = ?
       AND er.status NOT IN ('cancelled')`,
    [orgId],
  );
  const rows = mysqlRows<{ employee_id: number; exit_date: string | Date }>(result);
  if (rows.length === 0) return [];

  const employeeIds = [...new Set(rows.map((row) => Number(row.employee_id)))];
  const users = await queryInBatches(employeeIds, (batch) =>
    empDb("users")
      .where({ organization_id: orgId })
      .whereIn("id", batch)
      .whereNotNull("date_of_joining")
      .select("id", "date_of_joining"),
  );
  const joiningDates = new Map(
    users.map((user: any) => [Number(user.id), user.date_of_joining as string | Date]),
  );
  const counts = new Map<string, number>();

  for (const row of rows) {
    const joinedAt = joiningDates.get(Number(row.employee_id));
    if (!joinedAt) continue;
    const years = completeYearsBetween(joinedAt, row.exit_date);
    const bucket = years < 1
      ? "< 1 year"
      : years <= 2
        ? "1-2 years"
        : years <= 5
          ? "3-5 years"
          : years <= 10
            ? "6-10 years"
            : "10+ years";
    counts.set(bucket, (counts.get(bucket) || 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([bucket, count]) => ({ bucket, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Get rehire pool — employees eligible for rehire.
 * Criteria: exit_type is resignation, reason is not misconduct/performance,
 * and has an alumni profile with opted_in = true.
 */
export async function getRehirePool(orgId: number) {
  const db = getDB();

  const rows = await db.raw<any>(
    `SELECT
       er.id AS exit_request_id,
       er.employee_id,
       u.first_name,
       u.last_name,
       u.email,
       u.designation,
       er.exit_type,
       er.reason_category,
       er.actual_exit_date,
       ap.personal_email,
       ap.linkedin_url,
       ap.last_designation
     FROM exit_requests er
     LEFT JOIN empcloud.users u ON u.id = er.employee_id
     LEFT JOIN alumni_profiles ap ON ap.exit_request_id = er.id AND ap.opted_in = 1
     WHERE er.organization_id = ?
       AND er.status = 'completed'
       AND er.exit_type IN ('resignation', 'mutual_separation', 'end_of_contract')
       AND er.reason_category NOT IN ('misconduct', 'performance')
     ORDER BY er.actual_exit_date DESC
     LIMIT 100`,
    [orgId],
  );

  const data = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
  return data;
}

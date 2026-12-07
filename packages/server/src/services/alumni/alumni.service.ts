// ============================================================================
// ALUMNI SERVICE
// Manages alumni opt-in, profiles, and directory.
// ============================================================================

import { getDB } from "../../db/adapters";
import { findUserById, getEmpCloudDB } from "../../db/empcloud";
import { NotFoundError, ConflictError } from "../../utils/errors";
import { logger } from "../../utils/logger";

export async function optIn(
  orgId: number,
  employeeId: number,
  exitRequestId: string,
) {
  const db = getDB();

  // Verify exit request belongs to this org and employee
  const exit = await db.findOne<any>("exit_requests", {
    id: exitRequestId,
    organization_id: orgId,
    employee_id: employeeId,
  });
  if (!exit) {
    throw new NotFoundError("Exit request", exitRequestId);
  }

  // Check if already opted in
  const existing = await db.findOne("alumni_profiles", {
    exit_request_id: exitRequestId,
  });
  if (existing) {
    throw new ConflictError("Alumni profile already exists for this exit");
  }

  // Fetch employee info for defaults
  const employee = await findUserById(employeeId);

  const profile = await db.create("alumni_profiles", {
    exit_request_id: exitRequestId,
    employee_id: employeeId,
    organization_id: orgId,
    personal_email: employee?.email || null,
    opted_in: true,
    last_designation: employee?.designation || null,
    exit_date: exit.actual_exit_date || exit.last_working_date || null,
  });

  logger.info(`Alumni opt-in: employee ${employeeId} for exit ${exitRequestId}`);
  return profile;
}

export async function getProfile(orgId: number, profileId: string) {
  const db = getDB();
  const profile = await db.findOne("alumni_profiles", {
    id: profileId,
    organization_id: orgId,
  });
  if (!profile) {
    throw new NotFoundError("Alumni profile", profileId);
  }
  return profile;
}

export async function updateProfile(
  orgId: number,
  profileId: string,
  data: {
    personal_email?: string;
    phone?: string;
    linkedin_url?: string;
    opted_in?: boolean;
  },
) {
  const db = getDB();

  const existing = await db.findOne("alumni_profiles", {
    id: profileId,
    organization_id: orgId,
  });
  if (!existing) {
    throw new NotFoundError("Alumni profile", profileId);
  }

  const updated = await db.update("alumni_profiles", profileId, data);
  logger.info(`Alumni profile updated: ${profileId}`);
  return updated;
}

function mysqlRows<T>(result: any): T[] {
  return Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result;
}

const EMPLOYEE_LOOKUP_BATCH_SIZE = 500;

export async function listAlumni(
  orgId: number,
  params: { search?: string; page?: number; perPage?: number },
) {
  const db = getDB();
  const empDb = getEmpCloudDB();
  const page = params.page || 1;
  const perPage = params.perPage || 20;
  const offset = (page - 1) * perPage;
  const search = params.search?.trim().toLocaleLowerCase();

  // Read profiles and employees through their configured DB connections. Only
  // profiles with a corresponding EmpCloud user belong in the directory; this
  // also avoids rendering deleted users as "Employee #<id>" cards.
  const profiles = mysqlRows<any>(await db.raw<any>(
    `SELECT * FROM alumni_profiles
     WHERE organization_id = ? AND opted_in = 1
     ORDER BY created_at DESC`,
    [orgId],
  ));
  const employeeIds = [...new Set(
    profiles
      .map((profile: any) => Number(profile.employee_id))
      .filter((id: number) => Number.isFinite(id)),
  )];
  const employees: any[] = [];
  for (let start = 0; start < employeeIds.length; start += EMPLOYEE_LOOKUP_BATCH_SIZE) {
    const batch = employeeIds.slice(start, start + EMPLOYEE_LOOKUP_BATCH_SIZE);
    employees.push(...await empDb("users")
      .where({ organization_id: orgId })
      .whereIn("id", batch)
      .select("id", "first_name", "last_name", "email"));
  }
  const employeeById = new Map(employees.map((employee: any) => [Number(employee.id), employee]));
  const filtered = profiles.flatMap((profile: any) => {
    const employee = employeeById.get(Number(profile.employee_id));
    if (!employee) return [];

    const item = {
      ...profile,
      first_name: employee.first_name ?? null,
      last_name: employee.last_name ?? null,
      work_email: employee.email ?? null,
    };
    if (!search) return [item];

    const searchable = [
      item.first_name,
      item.last_name,
      item.work_email,
      item.personal_email,
      item.last_designation,
    ].filter(Boolean).join(" ").toLocaleLowerCase();
    return searchable.includes(search) ? [item] : [];
  });

  return {
    data: filtered.slice(offset, offset + perPage),
    total: filtered.length,
    page,
    perPage,
  };
}
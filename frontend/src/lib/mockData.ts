import type { Application, ApplicationInsert, ApplicationUpdate } from '../types/supabase';
import { applicationsService } from '../services/api';

export async function getApplications(): Promise<Application[]> {
  try {
    return await applicationsService.list();
  } catch (error) {
    console.error('Error fetching applications:', error);
    return [];
  }
}

export async function createApplication(data: ApplicationInsert): Promise<Application | null> {
  try {
    return await applicationsService.create(data);
  } catch (error) {
    console.error('Error creating application:', error);
    return null;
  }
}

export async function updateApplication(id: number, data: ApplicationUpdate): Promise<Application | null> {
  try {
    return await applicationsService.update(id, data);
  } catch (error) {
    console.error('Error updating application:', error);
    return null;
  }
}

export async function deleteApplication(id: number): Promise<boolean> {
  try {
    await applicationsService.delete(id);
    return true;
  } catch (error) {
    console.error('Error deleting application:', error);
    return false;
  }
}
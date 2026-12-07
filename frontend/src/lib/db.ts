import type { Application, ApplicationInsert, ApplicationUpdate } from '../types/supabase';
import { applicationsService } from '../services/api';

export const jobsDb = {
  init() {
    // No initialization needed for API
    return Promise.resolve(true);
  },

  async list(): Promise<Application[]> {
    try {
      return await applicationsService.list();
    } catch (error) {
      console.error('Error fetching applications:', error);
      return [];
    }
  },

  async add(application: ApplicationInsert): Promise<number> {
    try {
      const response = await applicationsService.create(application);
      return response.id;
    } catch (error) {
      console.error('Error creating application:', error);
      throw error;
    }
  },

  async update(application: ApplicationUpdate & { id: number }): Promise<boolean> {
    try {
      const { id, ...updates } = application;
      await applicationsService.update(id, updates);
      return true;
    } catch (error) {
      console.error('Error updating application:', error);
      return false;
    }
  },

  async delete(id: number): Promise<boolean> {
    try {
      await applicationsService.delete(id);
      return true;
    } catch (error) {
      console.error('Error deleting application:', error);
      return false;
    }
  }
};
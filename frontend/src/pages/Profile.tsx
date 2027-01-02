import { useState, useEffect } from 'react';
import { uploadResume } from '../lib/supabase';
import { useNavigate } from 'react-router-dom';
import { supabase, type User } from '../lib/supabase';
import { Download, Upload } from 'lucide-react';
import { LocalConnections } from '../components/LocalConnections';
import { ApiKeyManager } from '../components/ApiKeyManager';
import { DocumentManager } from '../components/DocumentManager';
import { ProfileResumeSettings } from '../components/ProfileResumeSettings';
import type { ImportedProfile } from '../types/profile';
import { OwlfferLoader } from '../components/OwlfferLoader';

interface UserMetadata {
  first_name?: string;
  last_name?: string;
  username?: string;
  [key: string]: string | undefined;
}

type ExtendedUser = User & {
  user_metadata: UserMetadata;
};

interface Address {
  street1: string;
  street2?: string;
  country: string;
  state: string;
  zip: string;
}

interface ImportedFields {
  firstName: string;
  lastName: string;
  phone: string;
}

interface ResumeInfo {
  publicUrl: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  fileType: string;
}

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-account-continuity
//# Web sign-in SHALL use the Supabase Apple identity and account ID, display saved names or email, explain private relay and report linked methods from identities.
const methods = new Map([
  ['apple', 'Apple'], ['google', 'Google'], ['github', 'GitHub'],
  ['linkedin_oidc', 'LinkedIn'], ['email', 'Email'],
]);

export function Profile() {
  const navigate = useNavigate();
  const [user, setUser] = useState<ExtendedUser | null>(null);
  const [saved, setSaved] = useState<{ id: string; username: string }>();
  const linked = [...new Set(user?.identities?.filter(identity => identity.user_id === user.id)
    .map(identity => methods.get(identity.provider) ?? identity.provider))];
  const hasApple = linked.includes('Apple');
  const id = user?.id;
  useEffect(() => {
    if (!id || !hasApple) return;
    let active = true;
    void supabase.from('profiles').select('id,username').eq('id', id).maybeSingle().then(({ data }) => {
      if (active && data?.id === id && data.username) setSaved(data);
    });
    return () => { active = false; };
  }, [id, hasApple]);

  const [address, setAddress] = useState<Address>({
    street1: '',
    street2: '',
    country: 'United States',
    state: '',
    zip: '',
  });
  const [importedFields, setImportedFields] = useState<ImportedFields>({
    firstName: '',
    lastName: '',
    phone: '',
  });
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [resumeInfo, setResumeInfo] = useState<ResumeInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDownloadingMarkdown, setIsDownloadingMarkdown] = useState(false);
  const [markdownError, setMarkdownError] = useState<string | null>(null);

  const getUsername = (userEmail: string | undefined) => {
    return userEmail ? userEmail.split('@')[0] : 'user';
  };

  const getUserMetadata = () => {
    if (!user) return { first_name: '', last_name: '', username: 'user' };
    return {
      first_name: user.user_metadata?.first_name || '',
      last_name: user.user_metadata?.last_name || '',
      username: user.user_metadata?.username || getUsername(user.email)
    };
  };

  const { first_name, last_name, username: userUsername } = getUserMetadata();

  const displayName = (saved && saved.id === id && saved.username) ||
    [first_name, last_name].filter(Boolean).join(' ') || user?.user_metadata?.full_name ||
    user?.user_metadata?.username || user?.email;

  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate('/login');
      } else {
        setUser(session.user as ExtendedUser);
        setLoading(false);
      }
    };

    void checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        navigate('/login');
      } else {
        setUser(session.user as ExtendedUser);
      }
    });

    return () => {
      subscription?.unsubscribe();
    };
  }, [navigate]);

  //= openspec/changes/animate-account-loading/specs/account-loading/spec.md#requirement-profile-startup
  //# The profile SHALL show a delayed curious pose with loading text until the initial session resolves.
  if (loading) {
    return (
      <OwlfferLoader
        mood="curious"
        message="Loading your profile…"
        className="min-h-[60vh] bg-gray-50"
      />
    );
  }

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleResumeUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setUploadError(null);

    try {
      const result = await uploadResume(file);
      setResumeInfo(result);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Failed to upload resume');
      console.error('Upload error:', error);
    } finally {
      setIsUploading(false);
      event.target.value = '';
    }
  };

  const handleProfileImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportSuccess(false);

    try {
      const text = await file.text();
      const data: ImportedProfile = JSON.parse(text);

      setImportedFields({
        firstName: data.nameData?.firstName || '',
        lastName: data.nameData?.lastName || '',
        phone: data.contactData?.phoneNumber || '',
      });

      setAddress({
        street1: data.addressData?.line1 || '',
        street2: '',
        country: data.addressData?.country || 'United States',
        state: data.addressData?.state || '',
        zip: data.addressData?.postalCode || '',
      });

      if (data.resumeData?.resumeBase64 && data.resumeData?.fileName) {
        const byteString = atob(data.resumeData.resumeBase64);
        const byteArray = new Uint8Array(byteString.length);
        for (let i = 0; i < byteString.length; i++) {
          byteArray[i] = byteString.charCodeAt(i);
        }
        const blob = new Blob([byteArray], { type: 'application/pdf' });
        const resumeFile = new File([blob], data.resumeData.fileName, { type: 'application/pdf' });

        setIsUploading(true);
        try {
          const result = await uploadResume(resumeFile);
          setResumeInfo(result);
        } catch (uploadErr) {
          setImportError(`Profile imported but resume upload failed: ${uploadErr instanceof Error ? uploadErr.message : 'Unknown error'}`);
        } finally {
          setIsUploading(false);
        }
      }

      setImportSuccess(true);
    } catch (err) {
      setImportError(err instanceof Error ? `Failed to parse profile JSON: ${err.message}` : 'Failed to parse profile JSON');
    } finally {
      event.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      console.log('Profile updated:', { address });
    } catch (error) {
      console.error('Failed to update profile:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadMarkdown = async () => {
    setMarkdownError(null);
    setIsDownloadingMarkdown(true);
    try {
      const { data, error } = await supabase.functions.invoke('profile-markdown');
      if (error) throw error;

      const blob = new Blob([data as string], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'profile.md';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMarkdownError(error instanceof Error ? error.message : 'Failed to generate profile.md');
    } finally {
      setIsDownloadingMarkdown(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 py-8 sm:py-12">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Page Header */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <h1 className="text-4xl font-bold text-gray-900">My Profile</h1>
            <p className="mt-2 text-gray-600">Manage your account settings and resume</p>
          </div>
          <div>
            <button
              onClick={handleDownloadMarkdown}
              disabled={isDownloadingMarkdown}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#861F41] bg-[#861F41]/10 rounded-md hover:bg-[#861F41]/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Download className="h-4 w-4" />
              {isDownloadingMarkdown ? 'Generating...' : 'Download profile.md'}
            </button>
            {markdownError && <p className="mt-1 text-xs text-red-600">{markdownError}</p>}
          </div>
        </div>

        {/* Account Information Card */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">Account Information</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <p className="block text-sm font-medium text-gray-700">{hasApple ? 'Display name' : 'Username'}</p>
              <div className="mt-2 p-3 bg-gray-50 rounded-md border border-gray-200">
                <p className="text-gray-900 font-medium wrap-anywhere">{hasApple ? displayName : '@' + userUsername}</p>
              </div>
            </div>
            <div>
              <p className="block text-sm font-medium text-gray-700">Email Address</p>
              <div className="mt-2 p-3 bg-gray-50 rounded-md border border-gray-200">
                <p className="text-gray-900 wrap-anywhere">{user?.email}</p>
                {/@privaterelay\.appleid\.com$/i.test(user?.email ?? '') && (
                  <p className="mt-2 text-sm text-gray-700">Apple’s private relay forwards messages to your inbox without sharing your personal email.</p>
                )}
              </div>
            </div>
          </div>
          {linked.length > 0 && <p className="mt-4 text-sm text-gray-700">Sign-in methods: {linked.join(', ')}</p>}
        </div>

        {/* Profile Details Form */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Personal Details</h2>

          {/* Profile JSON Import */}
          <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-100">
            <h4 className="text-sm font-medium text-blue-900 mb-1">Import from Profile JSON</h4>
            <p className="text-xs text-blue-700 mb-3">
              Upload a profile JSON file exported from a job board to auto-fill your details.
            </p>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleProfileImport}
              className="block text-sm text-blue-800
                file:mr-3 file:py-1.5 file:px-3
                file:rounded file:border-0
                file:text-xs file:font-semibold
                file:bg-blue-100 file:text-blue-700
                hover:file:bg-blue-200"
            />
            {importError && <p className="mt-2 text-xs text-red-600">{importError}</p>}
            {importSuccess && <p className="mt-2 text-xs text-green-600">Profile imported successfully.</p>}
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="firstName" className="block text-sm font-medium text-gray-700 mb-1">
                  First Name
                </label>
                <input
                  type="text"
                  id="firstName"
                  value={importedFields.firstName || first_name || ''}
                  placeholder="First Name"
                  disabled
                  className="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50 text-gray-600 cursor-not-allowed"
                />
              </div>
              <div>
                <label htmlFor="lastName" className="block text-sm font-medium text-gray-700 mb-1">
                  Last Name
                </label>
                <input
                  type="text"
                  id="lastName"
                  value={importedFields.lastName || last_name || ''}
                  placeholder="Last Name"
                  disabled
                  className="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50 text-gray-600 cursor-not-allowed"
                />
              </div>
            </div>

            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-gray-700 mb-1">
                Phone <span className="text-gray-500">(Optional)</span>
              </label>
              <input
                type="tel"
                id="phone"
                value={importedFields.phone}
                onChange={(e) => setImportedFields({ ...importedFields, phone: e.target.value })}
                placeholder="5551234567"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]"
              />
            </div>

            <div>
              <label htmlFor="address" className="block text-sm font-medium text-gray-700 mb-1">
                Street Address
              </label>
              <input
                type="text"
                id="address"
                value={address.street1}
                onChange={(e) => setAddress({ ...address, street1: e.target.value })}
                placeholder="1234 Main St"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]"
              />
            </div>

            <div>
              <label htmlFor="address2" className="block text-sm font-medium text-gray-700 mb-1">
                Address Line 2 <span className="text-gray-500">(Optional)</span>
              </label>
              <input
                type="text"
                id="address2"
                value={address.street2}
                onChange={(e) => setAddress({ ...address, street2: e.target.value })}
                placeholder="Apartment or suite"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <label htmlFor="country" className="block text-sm font-medium text-gray-700 mb-1">
                  Country
                </label>
                <select
                  id="country"
                  value={address.country}
                  onChange={(e) => setAddress({ ...address, country: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]"
                >
                  <option value="United States">United States</option>
                </select>
              </div>
              <div>
                <label htmlFor="state" className="block text-sm font-medium text-gray-700 mb-1">
                  State
                </label>
                <select
                  id="state"
                  value={address.state}
                  onChange={(e) => setAddress({ ...address, state: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]"
                >
                  <option value="">Select State</option>
                  <option value="CA">California</option>
                  <option value="NY">New York</option>
                  <option value="TX">Texas</option>
                  <option value="FL">Florida</option>
                  <option value="NJ">New Jersey</option>
                </select>
              </div>
              <div>
                <label htmlFor="zip" className="block text-sm font-medium text-gray-700 mb-1">
                  ZIP Code
                </label>
                <input
                  type="text"
                  id="zip"
                  value={address.zip}
                  onChange={(e) => setAddress({ ...address, zip: e.target.value })}
                  placeholder="12345"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41]"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-gray-200">
              <button
                type="submit"
                disabled={isLoading}
                className="bg-[#861F41] text-white px-6 py-2 rounded-md font-medium hover:bg-[#621531] focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-[#861F41] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isLoading ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>

        {/* Resume Upload Card */}
        <div className="bg-white rounded-lg shadow-sm p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">Resume</h2>

          <div className="mb-6">
            <label htmlFor="profile-resume" className="block text-sm font-medium text-gray-700 mb-3">
              Upload Resume <span className="text-gray-500">(PDF or Word, max 5MB)</span>
            </label>
            <div className="relative">
              <input
                type="file"
                id="profile-resume"
                accept=".pdf,.doc,.docx"
                onChange={handleResumeUpload}
                disabled={isUploading}
                className="block w-full text-sm text-gray-500 cursor-pointer
                  file:mr-4 file:py-2 file:px-4
                  file:rounded-md file:border-0
                  file:text-sm file:font-semibold
                  file:bg-[#861F41] file:text-white
                  hover:file:bg-[#621531]
                  disabled:opacity-50 disabled:cursor-not-allowed"
              />
              {isUploading && (
                <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                  <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-[#861F41]"></div>
                </div>
              )}
            </div>
            {uploadError && (
              <p className="mt-2 text-sm text-red-600 flex items-center">
                <span className="mr-1">⚠️</span> {uploadError}
              </p>
            )}
          </div>

          {resumeInfo && (
            <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
              <h3 className="text-sm font-semibold text-gray-900 mb-4 flex items-center">
                <Upload className="h-4 w-4 mr-2" />
                Current Resume
              </h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wide">File Name</p>
                  <p className="text-gray-900 font-medium">{resumeInfo.fileName}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wide">File Size</p>
                  <p className="text-gray-900">{formatFileSize(resumeInfo.fileSize)}</p>
                </div>
                <a
                  href={resumeInfo.publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center px-4 py-2 text-sm font-medium text-[#861F41] bg-[#861F41]/10 rounded-md hover:bg-[#861F41]/20 transition-colors"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Download Resume
                </a>
              </div>
            </div>
          )}

          {!resumeInfo && (
            <div className="bg-gray-50 rounded-lg p-8 border border-dashed border-gray-300 text-center">
              <Upload className="h-12 w-12 text-gray-400 mx-auto mb-3" />
              <p className="text-gray-600">No resume uploaded yet</p>
              <p className="text-sm text-gray-500 mt-1">Upload a file using the button above</p>
            </div>
          )}
          {user && <ProfileResumeSettings key={user.id} userId={user.id} />}
        </div>

        {/* Documents */}
        <div className="mt-6">
          <DocumentManager />
        </div>

        {user && <div className="mt-6"><LocalConnections key={user.id} account={user} /></div>}

        {/* Agent API Keys */}
        <div className="bg-white rounded-lg shadow-sm p-6 mt-6">
          <ApiKeyManager />
        </div>
      </div>
    </div>
  );
}

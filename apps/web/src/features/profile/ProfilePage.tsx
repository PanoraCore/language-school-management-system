import { useRef, useState } from 'react';
import { FaCamera } from 'react-icons/fa';
import { api, errorMessage } from '../../api/client';
import { toFormData, useGet, useInvalidate } from '../../api/hooks';
import type { EmployeeProfile, PublicUser, StudentProfile } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Avatar, Card, PageHeader, QueryState } from '../../components/ui/basic';
import { useToast } from '../../components/Toast';
import { enumLabel, formatDate } from '../../lib/format';
import { ChangePasswordForm } from '../auth/ChangePasswordForm';

type Profile = PublicUser & {
  employeeProfile: Omit<EmployeeProfile, 'permissions'> | null;
  studentProfile: Partial<StudentProfile> | null;
};

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const notify = useToast();
  const invalidate = useInvalidate();
  const profile = useGet<Profile>('/me/profile');
  const [phone, setPhone] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const savePhone = async () => {
    try {
      await api.patch('/me/profile', { phone: phone ?? '' });
      await invalidate(['/me/profile']);
      setPhone(null);
      notify('Profile updated');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const uploadImage = async (file: File) => {
    try {
      const { data } = await api.post<{ profileImageId: string }>('/me/image', toFormData({}, [file], 'file'));
      if (user) setUser({ ...user, profileImageId: data.profileImageId });
      await invalidate(['/me/profile']);
      notify('Photo updated');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  return (
    <>
      <PageHeader title="My profile" />
      <QueryState query={profile}>
        {(p) => (
          <div className="grid grid-2">
            <Card title="Details">
              <div className="row" style={{ marginBottom: 18, gap: 16 }}>
                <Avatar user={{ ...p, profileImageId: user?.profileImageId ?? p.profileImageId }} size={72} />
                <div>
                  <strong style={{ fontSize: 18 }}>
                    {p.firstName} {p.lastName}
                  </strong>
                  <div className="muted">{p.employeeProfile?.jobTitle ?? enumLabel(p.role)}</div>
                  <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 8 }} onClick={() => fileInput.current?.click()}>
                    <FaCamera /> Change photo
                  </button>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/*"
                    hidden
                    aria-label="Profile photo"
                    onChange={(e) => e.target.files?.[0] && uploadImage(e.target.files[0])}
                  />
                </div>
              </div>
              <dl className="dl">
                <dt>Email</dt>
                <dd>{p.email}</dd>
                <dt>Phone</dt>
                <dd>
                  {phone === null ? (
                    <span className="row">
                      {p.phone ?? '—'}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPhone(p.phone ?? '')}>
                        Edit
                      </button>
                    </span>
                  ) : (
                    <span className="row">
                      <input className="input" style={{ maxWidth: 200 }} aria-label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
                      <button type="button" className="btn btn-sm" onClick={savePhone}>
                        Save
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPhone(null)}>
                        Cancel
                      </button>
                    </span>
                  )}
                </dd>
                {p.employeeProfile && (
                  <>
                    <dt>Staff number</dt>
                    <dd>{p.employeeProfile.staffNumber}</dd>
                    <dt>Department</dt>
                    <dd>{p.employeeProfile.department ?? '—'}</dd>
                    <dt>Specialisation</dt>
                    <dd>{p.employeeProfile.specialization ?? '—'}</dd>
                    <dt>Start date</dt>
                    <dd>{formatDate(p.employeeProfile.startDate)}</dd>
                  </>
                )}
                {p.studentProfile && (
                  <>
                    <dt>Student number</dt>
                    <dd>{p.studentProfile.studentNumber}</dd>
                    <dt>Level</dt>
                    <dd>{p.studentProfile.cefrLevel ?? '—'}</dd>
                    <dt>Date of birth</dt>
                    <dd>{formatDate(p.studentProfile.dateOfBirth)}</dd>
                    <dt>Address</dt>
                    <dd>{[p.studentProfile.street, p.studentProfile.city, p.studentProfile.postcode].filter(Boolean).join(', ') || '—'}</dd>
                    <dt>Emergency contact</dt>
                    <dd>
                      {p.studentProfile.emergencyName ?? '—'} {p.studentProfile.emergencyPhone && `(${p.studentProfile.emergencyPhone})`}
                    </dd>
                  </>
                )}
              </dl>
              {p.studentProfile && (
                <p className="small muted" style={{ marginTop: 14 }}>
                  To change other details, please contact the school office.
                </p>
              )}
            </Card>
            <Card title="Password">
              <ChangePasswordForm />
            </Card>
          </div>
        )}
      </QueryState>
    </>
  );
}

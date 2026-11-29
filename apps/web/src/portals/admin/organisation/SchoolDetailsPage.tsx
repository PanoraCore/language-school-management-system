import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { type SchoolInput } from '@lsms/shared';
import { errorMessage } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { School } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { Breadcrumb } from '../../../components/layout/Breadcrumb';
import { Card, Field, PageHeader, QueryState } from '../../../components/ui/basic';
import { useToast } from '../../../components/Toast';

const nullsToEmpty = (s: School) =>
  Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v ?? ''])) as unknown as SchoolInput;

/** Legal, banking and invoice settings (used on every invoice PDF). */
export function SchoolDetailsPage() {
  const { can } = useAuth();
  const editable = can('SCHOOL_SETTINGS');
  const notify = useToast();
  const school = useGet<School>('/admin/school');
  const { register, handleSubmit, reset, watch } = useForm<SchoolInput>();
  useEffect(() => {
    if (school.data) reset(nullsToEmpty(school.data));
  }, [school.data, reset]);
  const save = useSend<SchoolInput>('put', '/admin/school', { invalidate: ['/admin/school'], onSuccess: () => notify('School details saved') });
  const vat = watch('vatRegistered');

  const text = (k: keyof SchoolInput, label: string, opts: { full?: boolean; type?: string; hint?: string } = {}) => (
    <Field label={label} htmlFor={`sc-${k}`} className={opts.full ? 'full' : ''} hint={opts.hint}>
      <input id={`sc-${k}`} className="input" type={opts.type ?? 'text'} disabled={!editable} {...register(k)} />
    </Field>
  );

  return (
    <>
      <Breadcrumb items={[{ label: 'Organisation' }, { label: 'School Details' }]} />
      <PageHeader title="School details" subtitle={editable ? 'These details appear on invoices' : 'Only administrators can change these details'} />
      <QueryState query={school}>
        {() => (
          <Card>
            <form
              className="form-grid"
              onSubmit={handleSubmit((v) =>
                save.mutate(
                  {
                    ...v,
                    vatRate: Number(v.vatRate),
                    paymentTermsDays: Number(v.paymentTermsDays),
                    lateInterest: Number(v.lateInterest),
                  },
                  { onError: (e) => notify(errorMessage(e), 'error') },
                ),
              )}
            >
              <div className="form-section-title">Identity</div>
              {text('legalName', 'Legal name')}
              {text('tradingName', 'Trading name')}
              {text('email', 'Email', { type: 'email' })}
              {text('phone', 'Phone')}
              {text('website', 'Website', { full: true })}
              <div className="form-section-title">Registered address</div>
              {text('street', 'Street', { full: true })}
              {text('city', 'City')}
              {text('postcode', 'Postcode')}
              {text('country', 'Country')}
              <div className="form-section-title">Legal & tax</div>
              {text('companiesHouseNo', 'Companies House number')}
              {text('charityNo', 'Charity number')}
              <Field label="VAT" htmlFor="sc-vatRegistered">
                <label className="checkbox">
                  <input id="sc-vatRegistered" type="checkbox" disabled={!editable} {...register('vatRegistered')} /> VAT registered
                </label>
              </Field>
              {vat && text('vatNumber', 'VAT number')}
              {vat && text('vatRate', 'Standard VAT rate (%)', { type: 'number' })}
              <div className="form-section-title">Bank details (shown on invoices)</div>
              {text('bankName', 'Bank')}
              {text('bankAccountName', 'Account name')}
              {text('bankAccountNumber', 'Account number')}
              {text('bankSortCode', 'Sort code')}
              {text('bankIban', 'IBAN')}
              {text('bankSwiftBic', 'SWIFT / BIC')}
              <div className="form-section-title">Invoices</div>
              {text('invoicePrefix', 'Number prefix', { hint: 'e.g. INV- gives INV-0001' })}
              {text('paymentTermsDays', 'Payment terms (days)', { type: 'number' })}
              {text('lateInterest', 'Late payment interest (%)', { type: 'number' })}
              {text('invoiceFooterNote', 'Footer note', { full: true })}
              {editable && (
                <div className="form-actions full">
                  <button type="submit" className="btn" disabled={save.isPending}>
                    {save.isPending ? 'Saving…' : 'Save details'}
                  </button>
                </div>
              )}
            </form>
          </Card>
        )}
      </QueryState>
    </>
  );
}

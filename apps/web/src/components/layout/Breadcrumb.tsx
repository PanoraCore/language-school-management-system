import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { FaHome } from 'react-icons/fa';

/** v1-style breadcrumb: home icon › section › page. The last item is the current page. */
export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav className="breadcrumb" aria-label="Breadcrumb">
      <FaHome aria-hidden />
      {items.map((item, i) => (
        <Fragment key={i}>
          <span aria-hidden>›</span>
          {item.to && i < items.length - 1 ? <Link to={item.to}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}
        </Fragment>
      ))}
    </nav>
  );
}

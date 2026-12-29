import assert from 'node:assert/strict';
import test from 'node:test';
import { componentHost } from './componentTestHost.mjs';

test('usage totals keep the localized visits label separate from the count and expose all scrollable tables', async () => {
  const hour = '2026-12-29T05:00:00.000Z';
  for (const visits of [0, 1, 2, 1501]) {
    const rows = visits ? [{ hour, browser: 'pi', network: 'testnet', visits, activeSeconds: 30, gameSeconds: 0 }] : [];
    const panel = componentHost('src/pages/AdminUsage.tsx', 'AdminUsage', {}, {
      useAdminLocale: () => ({ locale: 'de', t: key => key }),
      axiosClient: { get: async () => ({ data: { since: hour, until: '2026-12-29T06:00:00.000Z', rows } }) },
    });
    try {
      await panel.flush();
      const nodes = panel.nodes();
      const summary = nodes.find(node => node.type === 'dl');
      const [label, value] = summary.props.children[0].props.children;
      assert.equal(label.type, 'dt');
      assert.deepEqual(label.props.children, ['Aufrufe']);
      assert.equal(value.type, 'dd');
      assert.deepEqual(value.props.children, [visits.toLocaleString('de')]);
      const tables = nodes.filter(node => node.props.className === 'admin-usage-scroll');
      assert.equal(tables.length, 3);
      for (const { props } of tables) {
        assert.equal(props.tabIndex, 0);
        assert.equal(props.role, 'region');
        assert.ok(props['aria-labelledby'] && nodes.some(node => node.props.id === props['aria-labelledby']));
      }
    } finally {
      panel.unmount();
    }
  }
});

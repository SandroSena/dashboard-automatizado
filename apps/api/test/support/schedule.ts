/** Disparo válido do protocolo do Vercel Schedules (CloudEvent em headers). */
export function scheduleDispatch(): Request {
  return new Request('https://deployment.example/api/cleanup', {
    method: 'POST',
    headers: {
      'ce-specversion': '1.0',
      'ce-type': 'com.vercel.schedule.v1beta',
      'ce-source': '/schedules',
      'ce-id': 'exec-1',
      'ce-vssscheduledat': '2026-11-25T09:00:00.000Z',
      'ce-vssscheduleid': 'sch_1',
      'ce-vssschedulename': 'cleanup-expired',
      'ce-vssnamespace': 'default',
      'ce-vssschedulesource': 'static',
      'ce-vssexpression': '0 6 * * *',
    },
  });
}

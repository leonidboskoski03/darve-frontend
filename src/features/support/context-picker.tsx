import { ResourcePicker } from '@/design-system/resource-picker';
import { useResourceOptions } from '@/services/server-state/index';
import { contextKindLabels } from './model';
import type { SupportClient, SupportContext } from '@/services/support/index';

export function CreatorContextPicker({
  client,
  kind,
  ...props
}: {
  client: SupportClient;
  kind: SupportContext['kind'];
  excluded?: string[];
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
}) {
  const options = useResourceOptions(
    client.scope.key(['support', 'context-options', kind]),
    (offset, signal) => client.contextOptions(kind, offset, signal),
    true,
  );
  return (
    <ResourcePicker {...options} {...props} label={contextKindLabels[kind]} contextKind={kind} />
  );
}

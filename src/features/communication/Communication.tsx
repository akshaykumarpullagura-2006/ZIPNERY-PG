/**
 * Staff Communication page: building/floor/room chats, the notices board, polls, resident posts
 * (suggestions, feedback, lost & found, marketplace) and visitor passes.
 */
import { useEffect, useState } from 'react';
import { Megaphone, MessageSquare } from 'lucide-react';
import { useAsync } from '../../lib/hooks';
import { useBuilding } from '../access/useBuilding';
import { Tabs, Toast } from '../../components/ui';
import { BuildingPicker } from '../../components/BuildingPicker';
import { SectionPromoBanner } from '../../components/SectionPromoBanner';
import { getAdminActionCounts, subscribeAdminActionCounts } from './api';
import { Chat } from './components/Chat';
import { Notices } from './components/Notices';
import { PollsAdmin } from './components/PollsAdmin';
import { ResidentPosts } from './components/ResidentPosts';
import { VisitorPassesAdmin } from './components/VisitorPassesAdmin';

type Tab = 'chat' | 'notices' | 'polls' | 'posts' | 'visitors';

export default function Communication() {
  const { buildingId } = useBuilding();
  const [tab, setTab] = useState<Tab>('chat');
  const [toast, setToast] = useState<string | null>(null);
  const counts = useAsync(() => getAdminActionCounts(), []);
  const pendingVisitors = counts.data?.communication ?? 0;

  useEffect(() => subscribeAdminActionCounts(() => counts.reload()), [counts.reload]);

  return (
    <>
      <SectionPromoBanner
        fromTop
        eyebrow="COMMUNITY BROADCAST"
        title="Connected Residents, Clear Announcements."
        subtitle="Publish official hostel notices, manage community discussions, conduct polls, and review visitor requests."
        imageSrc="/owner-assets/lounge-promo.jpg"
        controls={<BuildingPicker />}
        primaryAction={{
          label: 'Post Notice',
          onClick: () => setTab('notices'),
          icon: Megaphone,
        }}
        secondaryAction={{
          label: 'Resident Chats',
          onClick: () => setTab('chat'),
          icon: MessageSquare,
        }}
      />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'chat', label: 'Chats' },
          { id: 'notices', label: 'Notices & announcements' },
          { id: 'polls', label: 'Polls' },
          { id: 'posts', label: 'Resident posts' },
          {
            id: 'visitors',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <span>Visitor passes</span>
                {pendingVisitors > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#B9674B] text-white text-[11px] font-bold tabular">
                    {pendingVisitors}
                  </span>
                )}
              </span>
            ),
          },
        ]}
      />
      {tab === 'chat' && <Chat buildingId={buildingId} staffView />}
      {tab === 'notices' && <Notices onToast={setToast} />}
      {tab === 'polls' && <PollsAdmin onToast={setToast} />}
      {tab === 'posts' && <ResidentPosts onToast={setToast} />}
      {tab === 'visitors' && (
        <VisitorPassesAdmin
          onToast={(msg) => {
            setToast(msg);
            counts.reload();
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

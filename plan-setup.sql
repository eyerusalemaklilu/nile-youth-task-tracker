-- =====================================================================
-- ENYN Annual Plan: database add-on.
-- Run ONCE: Supabase -> SQL Editor -> New query -> paste all -> Run.
-- (Run it AFTER the original supabase-setup.sql. It does not touch your old data.)
-- =====================================================================

create table if not exists public.plan_people (
  name  text primary key,
  email text not null default ''
);

create table if not exists public.plan_items (
  id           uuid primary key default gen_random_uuid(),
  sn           text not null unique,
  goal_no      int  not null,
  goal         text not null,
  title        text not null,
  priority     text not null default 'Medium' check (priority in ('High','Medium','Low')),
  timeframe    text not null default '',
  start_date   date,
  end_date     date,
  recurrence   text not null default 'once' check (recurrence in ('once','ongoing','opportunity')),
  leads        text[] not null default '{}',
  outcomes     text not null default '',
  targets      text not null default '',
  resources    text not null default '',
  status       text not null default 'not_started' check (status in ('not_started','in_progress','done')),
  progress     int  not null default 0 check (progress between 0 and 100),
  started_at   timestamptz,
  completed_at timestamptz,
  work_plan    text not null default '',
  work_plan_by uuid references public.profiles(id) on delete set null,
  work_plan_at timestamptz,
  sort         int  not null default 0,
  updated_at   timestamptz not null default now()
);

create table if not exists public.plan_updates (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references public.plan_items(id) on delete cascade,
  user_id     uuid references public.profiles(id) on delete set null,
  kind        text not null default 'progress' check (kind in ('started','progress','done','note')),
  progress    int  not null default 0,
  text        text not null default '',
  next_steps  text not null default '',
  created_at  timestamptz not null default now(),
  notified_at timestamptz
);

create table if not exists public.plan_comments (
  id          uuid primary key default gen_random_uuid(),
  update_id   uuid not null references public.plan_updates(id) on delete cascade,
  item_id     uuid not null references public.plan_items(id) on delete cascade,
  user_id     uuid references public.profiles(id) on delete set null,
  text        text not null,
  created_at  timestamptz not null default now(),
  notified_at timestamptz
);

-- used only by the Google automation (so nobody gets the same reminder twice)
create table if not exists public.plan_notifications (
  key        text primary key,
  created_at timestamptz not null default now()
);

create index if not exists plan_updates_item  on public.plan_updates (item_id);
create index if not exists plan_comments_upd  on public.plan_comments (update_id);

-- ---------- who is a lead of a task (matched by the email saved in plan_people) ----------
create or replace function public.is_plan_lead(item_leads text[]) returns boolean
language sql security definer stable set search_path = public as $$
  select coalesce((select p.active from public.profiles p
    where p.id = auth.uid()
      and exists (select 1 from public.plan_people pp
                  where pp.name = any(item_leads) and pp.email <> '' and lower(pp.email) = lower(p.email))), false)
$$;
create or replace function public.can_update_plan(item uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.plan_items i where i.id = item and public.is_plan_lead(i.leads))
$$;
revoke all on function public.is_plan_lead(text[]), public.can_update_plan(uuid) from public, anon;
grant execute on function public.is_plan_lead(text[]), public.can_update_plan(uuid) to authenticated;

-- ---------- Row Level Security ----------
alter table public.plan_people        enable row level security;
alter table public.plan_items         enable row level security;
alter table public.plan_updates       enable row level security;
alter table public.plan_comments      enable row level security;
alter table public.plan_notifications enable row level security;
revoke all on public.plan_people, public.plan_items, public.plan_updates, public.plan_comments, public.plan_notifications from anon;
revoke all on public.plan_notifications from authenticated;

create policy "pp read"  on public.plan_people for select to authenticated using (public.is_active());
create policy "pp write" on public.plan_people for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "pi read"   on public.plan_items for select to authenticated using (public.is_active());
create policy "pi insert" on public.plan_items for insert to authenticated with check (public.is_admin());
create policy "pi update" on public.plan_items for update to authenticated using (public.is_admin() or public.is_plan_lead(leads)) with check (public.is_admin() or public.is_plan_lead(leads));
create policy "pi delete" on public.plan_items for delete to authenticated using (public.is_admin());

create policy "pu read"   on public.plan_updates for select to authenticated using (public.is_active());
create policy "pu insert" on public.plan_updates for insert to authenticated with check (public.is_active() and user_id = auth.uid() and public.can_update_plan(item_id));
create policy "pu delete" on public.plan_updates for delete to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "pc read"   on public.plan_comments for select to authenticated using (public.is_active());
create policy "pc insert" on public.plan_comments for insert to authenticated with check (public.is_active() and user_id = auth.uid());
create policy "pc delete" on public.plan_comments for delete to authenticated using (user_id = auth.uid() or public.is_admin());

-- live updates
alter publication supabase_realtime add table public.plan_people, public.plan_items, public.plan_updates, public.plan_comments;

-- ---------- People who lead tasks: FILL IN the emails (or do it later in the app: Annual plan -> Lead emails) ----------
insert into public.plan_people (name,email) values
  ('Biruk Messele',''),
  ('Eyerusalem Aklilu','aklilueyerusalem05@gmail.com'),
  ('Fasika Belay',''),
  ('Gifti Negera',''),
  ('Obsy',''),
  ('Yeneneh Zeleke',''),
  ('Yordanos Bazezew','')
on conflict (name) do nothing;

-- ---------- The 2026/27 annual work plan (32 tasks) ----------
insert into public.plan_items (sn,goal_no,goal,title,priority,timeframe,start_date,end_date,recurrence,leads,outcomes,targets,resources,sort) values
  ('1.1',1,'Strengthen ENYN''s Institutional and Operational Foundation.','Develop and implement Standard Operating Procedures (SOPs) for social media posts and content management.','High','July - Aug 2026','2026-07-01','2026-08-31','once',array['Yeneneh Zeleke']::text[],'Consistent and high-quality content across all official social media platforms, ensuring brand and messaging alignment.','A finalized SOP document is created and adopted. Content is published consistently as per the SOP.','Fully resourced (Internal)',101),
  ('1.2',1,'Strengthen ENYN''s Institutional and Operational Foundation.','Develop and implement a Task Tracker Tool to monitor members'' responsibilities, progress, and follow-up activities.','High','July - Aug 2026','2026-07-01','2026-08-31','once',array['Eyerusalem Aklilu']::text[],'Improved accountability, transparency, and monitoring of task progress within the Steering Committee.','A functional task tracker is developed and used by all members.','Fully resourced (Internal)',102),
  ('1.3',1,'Strengthen ENYN''s Institutional and Operational Foundation.','Prepare an Annual Plan/Work Plan for the network''s activities for the 2026/27 year; make discussion on it and complete the final draft','High','July - Aug 2026','2026-07-01','2026-08-31','once',array['Fasika Belay']::text[],'A comprehensive, guiding document that outlines the network''s goals, activities, and strategies for the year.','An approved Annual Work Plan document is finalized.','NBD and Partners',103),
  ('1.4',1,'Strengthen ENYN''s Institutional and Operational Foundation.','Develop and finalize a membership registration and management system, including criteria for Honorable, Corporate, and Associate membership categories.','High','Aug - Sep 2026','2026-08-01','2026-09-30','once',array['Gifti Negera']::text[],'A clear and structured process for onboarding and managing diverse members, ensuring inclusivity and sustainability.','A membership database is created and contains records of registered members.','Fully resourced (Internal)',104),
  ('1.5',1,'Strengthen ENYN''s Institutional and Operational Foundation.','Develop and adopt an Advocacy and Communication Strategy to guide the network''s public engagement.','High','Aug 2026','2026-08-01','2026-08-31','once',array['Yeneneh Zeleke']::text[],'A clear, strategic framework for all communication and advocacy activities, ensuring alignment and effectiveness.','A finalized and approved Advocacy and Communication Strategy document.','Fully resourced (Internal)',105),
  ('2.1',2,'Strengthen Membership Capacity and Knowledge','Coordinate and provide fundamental training for members on transboundary water governance, hydropolitics, peacebuilding, peaceful advocacy, and water diplomacy.','High','Aug 2026','2026-08-01','2026-08-31','once',array['Fasika Belay']::text[],'Enhanced foundational knowledge of members on Nile hydropolitics and diplomacy, enabling informed and peaceful engagement.','At least 1 foundational training session is conducted for Steering Committee and members.','Fully resourced (Internal)',201),
  ('2.2',2,'Strengthen Membership Capacity and Knowledge','Coordinate and provide fundamental training for members on climate change, climate action, water security, and sustainability.','Medium','Oct 2026','2026-10-01','2026-10-31','once',array['Fasika Belay','Gifti Negera']::text[],'Members understand the linkages between climate change, water resources, and sustainability, enabling informed advocacy.','At least 1 climate-focused training session is conducted.','NBD and Partners',202),
  ('2.3',2,'Strengthen Membership Capacity and Knowledge','Coordinate and provide fundamental training for members on grant writing and proposal development.','High','Sep 2026','2026-09-01','2026-09-30','once',array['Fasika Belay']::text[],'Members and the network have the skills to develop high-quality grant proposals, increasing financial sustainability.','At least 1 grant-writing training session is conducted.','NBD and Partners',203),
  ('2.4',2,'Strengthen Membership Capacity and Knowledge','Conduct youth awareness sessions on the link between the Nile, safe water, WASH, and public health.','Medium','Oct 2026','2026-10-01','2026-10-31','once',array['Biruk Messele']::text[],'Enhanced public awareness on the connection between water resources, WASH, and community health.','At least 1 awareness session is conducted in a community or school.','NBD and Partners',204),
  ('3.1',3,'Increase Youth Engagement, Visibility, and Advocacy.','Create and publish awareness content on Nile water politics, issues, and hydropower facts (including "Nile Fact of the Week" series).','Medium','Bi-weekly (Ongoing)','2026-07-01',null,'ongoing',array['Yeneneh Zeleke','Yordanos Bazezew']::text[],'Increased public awareness and understanding of Nile water issues, positioning ENYN as a key voice on the matter.','2 pieces of content published per week on official social media platforms. "Nile Fact of the Week" is published weekly.','Fully resourced (Internal)',301),
  ('3.2',3,'Increase Youth Engagement, Visibility, and Advocacy.','Organize Bimonthly Nile Youth Dialogue sessions with youth members across Ethiopia to discuss climate change, water security, Nile water politics, including school engagement events.','High','Bimonthly (Ongoing)','2026-07-01',null,'ongoing',array['Biruk Messele']::text[],'A regular platform for youth to learn, discuss, and contribute to national dialogues on the Nile. Young students are actively engaged.','One dialogue session held each month. At least 1 school engagement event is organized.','Internal and Partners',302),
  ('3.3',3,'Increase Youth Engagement, Visibility, and Advocacy.','Celebrate Nile Day through advocacy, including mobilizing youth for a social media campaign (e.g., 1,000 posts) and organizing an event with the Water and Energy Minister.','Medium','Feb 2027','2027-02-01','2027-02-28','once',array['Yeneneh Zeleke']::text[],'High visibility for the network and the Nile cause, demonstrating youth engagement to high-level stakeholders.','A social media campaign with 1,000+ posts is executed. An event with the Minister is organized.','NBD and Partners',303),
  ('3.4',3,'Increase Youth Engagement, Visibility, and Advocacy.','Launch a "Member Spotlight" series to feature and recognize active members.','Low','Monthly (Ongoing)','2026-07-01',null,'ongoing',array['Yordanos Bazezew']::text[],'Increased member motivation and a sense of community. Public recognition of youth contributions.','One Member Spotlight is published each month.','Fully resourced (Internal)',304),
  ('3.5',3,'Increase Youth Engagement, Visibility, and Advocacy.','Develop youth position papers and policy briefs on key water governance issues for advocacy.','Low','Jan 2027','2027-01-01','2027-01-31','once',array['Gifti Negera','Biruk Messele']::text[],'The youth perspective is documented and ready for presentation to policymakers, influencing decision-making.','At least 1 policy brief or position paper is developed.','Fully resourced (Internal)',305),
  ('3.6',3,'Increase Youth Engagement, Visibility, and Advocacy.','Organize a Hydrodiplomacy Forum to bring together youth, experts, and policymakers on transboundary water cooperation.','Low','27 Apr 2027','2027-04-27','2027-04-30','once',array['Eyerusalem Aklilu','Fasika Belay']::text[],'A high-level platform for dialogue on water cooperation is established, showcasing ENYN''s leadership.','One Hydrodiplomacy Forum is organized and held.','NBD and Partners',306),
  ('3.7',3,'Increase Youth Engagement, Visibility, and Advocacy.','Participate in national consultations on water and environmental policies.','Medium','As opportunities arise',null,null,'opportunity',array['Biruk Messele','Gifti Negera']::text[],'Youth representation in national policy processes, leading to the institutionalization of youth engagement.','ENYN participates in at least 1 national consultation.','NBD and Partners',307),
  ('4.1',4,'Conduct Strategic Outreach, Partnership Building, and Resource Mobilization.','Conduct stakeholder mapping to identify key stakeholders, potential partners, and collaboration opportunities.','High','Aug 2026','2026-08-01','2026-08-31','once',array['Eyerusalem Aklilu']::text[],'A clear understanding of the stakeholder landscape, enabling strategic engagement and partnership building','A completed stakeholder mapping','Fully resourced (Internal)',401),
  ('4.2',4,'Conduct Strategic Outreach, Partnership Building, and Resource Mobilization.','Develop a comprehensive Resource Mobilization Plan to guide fundraising activities.','Medium','Sep 2026','2026-09-01','2026-09-30','once',array['Obsy']::text[],'A clear and actionable strategy for securing financial and in-kind resources for the network.','An approved Resource Mobilization Plan document.','Fully resourced (Internal)',402),
  ('4.3',4,'Conduct Strategic Outreach, Partnership Building, and Resource Mobilization.','Build strategic partnerships with government agencies, academic institutions, CSOs, and development partners.','Medium','Oct 2026','2026-10-01','2026-10-31','once',array['Eyerusalem Aklilu']::text[],'A strong network of partners that can provide technical, financial, and institutional support.','Partnerships are formalized with at least 2 key institutions.','NBD and Partners',403),
  ('4.4',4,'Conduct Strategic Outreach, Partnership Building, and Resource Mobilization.','Search for relevant grant and funding opportunities and implement the resource mobilization strategy.','Medium','Oct 2026','2026-10-01','2026-10-31','once',array['Obsy']::text[],'A pipeline of potential funding sources and a clear strategy for securing resources for the network.','A list of relevant grant/funding opportunities is created and pursued.','Fully resourced (Internal)',404),
  ('4.5',4,'Conduct Strategic Outreach, Partnership Building, and Resource Mobilization.','Develop high-quality grant proposals that reflect the network''s objectives, priorities, and impact areas.','Medium','Sep 2026','2026-09-01','2026-09-30','once',array['Obsy','Fasika Belay']::text[],'Proposals submitted to potential donors, leading to secured funding for network activities.','At least 1 high-quality grant proposal submitted.','Fully resourced (Internal)',405),
  ('4.6',4,'Conduct Strategic Outreach, Partnership Building, and Resource Mobilization.','Develop a strategy to engage diaspora youth members to collaborate with the network.','Low','Nov 2026','2026-11-01','2026-11-30','once',array['Biruk Messele']::text[],'Diaspora youth are connected to and contributing to ENYN''s activities, expanding the network''s reach and expertise.','A diaspora engagement strategy is developed and initial outreach is conducted.','Fully resourced (Internal)',406),
  ('5.1',5,'Promote Environmental Stewardship and Community Engagement.','Organize a community clean-up campaign around a river, stream, or water source.','Medium','Sep 2026','2026-09-01','2026-09-30','once',array['Yeneneh Zeleke']::text[],'A tangible contribution to environmental protection and community health, enhancing ENYN''s visibility.','At least 1 clean-up campaign is organized and conducted.','NBD and Partners',501),
  ('5.2',5,'Promote Environmental Stewardship and Community Engagement.','Coordinate a tree-planting campaign as a climate action initiative.','High','Aug - Sep 2026','2026-08-01','2026-09-30','once',array['Yeneneh Zeleke']::text[],'Contribution to environmental sustainability and climate resilience. Increased public visibility for ENYN''s climate action.','A tree-planting campaign with a target number of trees is organized.','NBD and Partners',502),
  ('5.3',5,'Promote Environmental Stewardship and Community Engagement.','Promote handwashing, safe water storage, and household water treatment through youth volunteers.','Medium','Oct 2026','2026-10-01','2026-10-31','once',array['Gifti Negera']::text[],'Improved public health practices in communities, demonstrating the link between water and health.','A public health awareness campaign is conducted.','NBD and Partners',503),
  ('6.1',6,'Improve Internal Communication, Coordination, and Representation.','Establish and manage official communication channels (Social Media, WhatsApp/Telegram Group).','Medium','Sep 2026','2026-09-01','2026-09-30','once',array['Yordanos Bazezew']::text[],'Effective internal and external communication, fostering engagement and information sharing.','All channels are active and managed.','Fully resourced (Internal)',601),
  ('6.2',6,'Improve Internal Communication, Coordination, and Representation.','Design official templates for posters and announcements and introduce Steering Committee members on social media.','Medium','Ongoing','2026-07-01',null,'ongoing',array['Yordanos Bazezew']::text[],'A professional and recognizable brand identity is established, building credibility.','Templates are created and SC members are introduced.','Fully resourced (Internal)',602),
  ('6.3',6,'Improve Internal Communication, Coordination, and Representation.','Provide comprehensive event communication (announcement posters, event coverage, recap reports).','Medium','Ongoing','2026-07-01',null,'ongoing',array['Yordanos Bazezew']::text[],'All ENYN events are well-publicized and documented, maximizing visibility and impact.','All events have a poster, coverage, and a recap.','Fully resourced (Internal)',603),
  ('6.4',6,'Improve Internal Communication, Coordination, and Representation.','Maintain proper documentation of necessary network documents, meeting records, and activity reports (Google Drive).','High','Ongoing','2026-07-01',null,'ongoing',array['Eyerusalem Aklilu']::text[],'A well-organized and accessible archive of all official documents, ensuring institutional memory and transparency.','All minutes, reports, and key documents are properly filed and accessible.','Fully resourced (Internal)',604),
  ('6.5',6,'Improve Internal Communication, Coordination, and Representation.','Prepare and submit a monthly communication report for the committee.','High','Ongoing','2026-07-01',null,'ongoing',array['Yordanos Bazezew']::text[],'The Steering Committee has a clear understanding of communication progress and impact.','A monthly report is submitted.','Fully resourced (Internal)',605),
  ('6.6',6,'Improve Internal Communication, Coordination, and Representation.','Prepare annual performance reports and progress updates for submission to EthNDF/NBD.','Low','Dec 2026','2026-12-01','2026-12-31','once',array['Eyerusalem Aklilu']::text[],'Accountability to the host institution and regional body is demonstrated.','An annual performance report is submitted to EthNDF and NBD.','Fully resourced (Internal)',606),
  ('6.7',6,'Improve Internal Communication, Coordination, and Representation.','Nominate and support representatives to regional Nile Basin youth platforms.','Medium','As opportunities arise',null,null,'opportunity',array['Biruk Messele']::text[],'Ethiopia''s youth voice is represented in regional dialogues and decision-making processes.','At least 1 youth representative is nominated and supported to participate in a regional platform.','Fully resourced (Internal)',607)
on conflict (sn) do nothing;

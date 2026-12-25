drop policy if exists qt_chess_room_read on realtime.messages;
create policy qt_chess_room_read on realtime.messages
for select to authenticated
using (realtime.topic() like 'qt-chess-%');

drop policy if exists qt_chess_room_send on realtime.messages;
create policy qt_chess_room_send on realtime.messages
for insert to authenticated
with check (realtime.topic() like 'qt-chess-%');
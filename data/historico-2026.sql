-- =====================================================================
--  Histórico 2026: carga única de la «Hoja corredores equipo 2026».
--  Solo AÑADE: carreras que faltaban y participaciones que faltaban.
--  No borra ni cambia ningún puesto que ya estuviera en la app (lo que
--  pusieron los corredores manda sobre la hoja). Solo rellena la
--  posición en la general donde estaba vacía.
--  Se puede volver a ejecutar: no duplica nada.
--  Se dejan fuera las filas «No iniciada» y las que no tienen fecha.
-- =====================================================================
begin;

-- 1) Carreras de la hoja que no estaban en la app ---------------------
insert into public.races (name, date, place, province, country, modality, subtype, notes)
select v.name, v.date::date, v.place, v.province, v.country, v.modality, v.subtype, v.notes
from (values
  ('Motorland',                               '2026-01-17', 'Alcañiz',               'Teruel',    'España', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('La Zaida',                                '2026-02-15', 'La Zaida',              'Zaragoza',  'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('Super Cup Banyoles',                      '2026-02-22', 'Banyoles',              'Girona',    'España', 'BTT',       'XCO',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('XII BTT Pina de Ebro',                    '2026-03-01', 'Pina de Ebro',          'Zaragoza',  'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('IV Open Ribera Baja del Ebro - Quinto',   '2026-03-15', 'Quinto',                'Zaragoza',  'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('Trofeo Óscar Llanos',                     '2026-03-15', null,                    null,        'España', 'Carretera', null,          'Histórico 2026 (hoja) · lugar sin indicar'),
  ('Terrall Garrigues',                       '2026-04-12', null,                    null,        'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · lugar sin indicar'),
  ('Secans de la Noguera',                    '2026-04-19', 'Algerri',               'Lleida',    'España', 'BTT',       'XCM',         'Histórico 2026 (hoja)'),
  ('El Catllar',                              '2026-04-19', 'El Catllar',            'Tarragona', 'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('XIII Rompepiernas',                       '2026-04-25', 'Sos del Rey Católico',  'Zaragoza',  'España', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('La Pallaresa',                            '2026-04-25', 'Tremp',                 'Lleida',    'España', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('Cataluña XCUM Ultra Maratón',             '2026-05-09', 'Castellví de la Marca', 'Barcelona', 'España', 'BTT',       'UXCM',        'Histórico 2026 (hoja)'),
  ('Buscallada',                              '2026-05-10', 'Ponts',                 'Lleida',    'España', 'BTT',       'XCM',         'Histórico 2026 (hoja)'),
  ('Montsec',                                 '2026-05-16', 'Balaguer',              'Lleida',    'España', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('V BTT Meandros',                          '2026-05-17', 'Sástago',               'Zaragoza',  'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('XLV La Vall dels Avellaners',             '2026-05-17', null,                    null,        'España', 'Carretera', null,          'Histórico 2026 (hoja) · lugar sin indicar'),
  ('La Magia del Grial',                      '2026-05-30', 'Huesca',                'Huesca',    'España', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('IV Open Ribera Baja del Ebro - Gelsa',    '2026-05-31', 'Gelsa',                 'Zaragoza',  'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('3 Nacions',                               '2026-06-06', 'Puigcerdà',             'Girona',    'España', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('Castellgalí',                             '2026-06-14', 'Castellgalí',           'Barcelona', 'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('QH',                                      '2026-06-20', 'Sabiñánigo',            'Huesca',    'España', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('Pedals de Foc',                           '2026-06-27', 'Vielha',                'Lleida',    'España', 'BTT',       'XCM',         'Histórico 2026 (hoja)'),
  ('Puro Pirineo - 1ª carrera',               '2026-06-27', 'Castejón de Sos',       'Huesca',    'España', 'BTT',       'XCM',         'Histórico 2026 (hoja)'),
  ('Puro Pirineo - 2ª carrera',               '2026-06-28', 'Castejón de Sos',       'Huesca',    'España', 'BTT',       'XCM',         'Histórico 2026 (hoja)'),
  ('Mont Blanc',                              '2026-07-11', 'Mont Blanc',            null,        'Italia', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('Across Girona',                           '2026-08-29', 'Girona',                'Girona',    'España', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('BTT Serra d''Almenara',                   '2026-09-06', 'Bellcaire d''Urgell',   'Lleida',    'España', 'BTT',       'XCM',         'Histórico 2026 (hoja)'),
  ('Critérium de Alcañiz',                    '2026-09-06', 'Alcañiz',               'Teruel',    'España', 'Carretera', 'Critérium',   'Histórico 2026 (hoja)'),
  ('Villa de Binéfar',                        '2026-09-12', 'Binéfar',               'Huesca',    'España', 'Carretera', null,          'Histórico 2026 (hoja)'),
  ('A per la Cabra',                          '2026-09-13', 'Tivissa',               'Tarragona', 'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('Trofeo de San Mateo',                     '2026-09-19', null,                    null,        'España', 'Carretera', null,          'Histórico 2026 (hoja) · lugar sin indicar'),
  ('Emburgada Bike Race',                     '2026-09-27', 'El Perelló',            'Tarragona', 'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa'),
  ('Transbessons',                            '2026-09-27', 'Juneda',                'Lleida',    'España', 'BTT',       'XCM',         'Histórico 2026 (hoja)'),
  ('VIII BTT El Tozal de Escatrón',           '2026-10-25', 'Escatrón',              'Zaragoza',  'España', 'BTT',       'XCM',         'Histórico 2026 (hoja) · puntúa en copa')
) as v(name, date, place, province, country, modality, subtype, notes)
where not exists (select 1 from public.races r where r.date = v.date::date and r.name = v.name);

-- 2) Participaciones que faltaban --------------------------------------
--    carrera (nombre exacto en la app) · fecha · corredor (nombre en la app)
--    · categoría · puesto en categoría · puesto en la general
--    Puesto vacío = la hoja dice «Otros» o no dice nada (participó, sin podio conocido).
insert into public.results (race_id, runner_id, runner_name, category, position, general_position, podium_type)
select ra.id, ru.id, ru.name, coalesce(v.category, ru.category), v.position, v.general_position, 'suelta'
from (values
  -- Carlos Capdevila
  ('TRANSVELILLENSE',                        '2026-03-28', 'Carlos Capdevila', null,  null::int, null::int),
  ('La Zaida',                               '2026-02-15', 'Carlos Capdevila', null,  null, null),
  ('XII BTT Pina de Ebro',                   '2026-03-01', 'Carlos Capdevila', 'M40', 1,    null),
  ('IV Open Ribera Baja del Ebro - Quinto',  '2026-03-15', 'Carlos Capdevila', null,  null, null),
  ('RIBAROJA D''EBRE',                       '2026-04-12', 'Carlos Capdevila', null,  null, null),
  ('Algars',                                 '2026-04-26', 'Carlos Capdevila', 'M40', 3,    null),
  ('IV Open Ribera Baja del Ebro - Gelsa',   '2026-05-31', 'Carlos Capdevila', null,  null, 2),
  ('Cataluña XCUM Ultra Maratón',            '2026-05-09', 'Carlos Capdevila', null,  null, null),
  ('BTT Serra d''Almenara',                  '2026-09-06', 'Carlos Capdevila', null,  null, null),
  ('Mar de Aragón',                          '2026-09-27', 'Carlos Capdevila', null,  null, 3),
  ('4ermites',                               '2026-10-18', 'Carlos Capdevila', null,  null, null),
  ('VIII BTT El Tozal de Escatrón',          '2026-10-25', 'Carlos Capdevila', null,  1,    1),
  ('Pedals de Foc',                          '2026-06-27', 'Carlos Capdevila', null,  null, null),
  ('3 Nacions',                              '2026-06-06', 'Carlos Capdevila', null,  null, null),
  ('V BTT Meandros',                         '2026-05-17', 'Carlos Capdevila', null,  null, null),
  -- Dani Díaz
  ('Montmaneu 494 (Llarg)',                  '2026-03-22', 'Dani Díaz',        null,  null, 2),
  ('Buscallada',                             '2026-05-10', 'Dani Díaz',        null,  null, null),
  ('BTT Serra d''Almenara',                  '2026-09-06', 'Dani Díaz',        null,  null, null),
  ('VIII BTT El Tozal de Escatrón',          '2026-10-25', 'Dani Díaz',        'M40', 1,    2),
  -- David Perelló
  ('Terrall Garrigues',                      '2026-04-12', 'David Perelló',    null,  null, null),
  -- Eduardo Torres
  ('TRANSVELILLENSE',                        '2026-03-28', 'Eduardo Torres',   null,  null, null),
  ('Montmaneu 494 (Llarg)',                  '2026-03-22', 'Eduardo Torres',   null,  null, null),
  ('RIBAROJA D''EBRE',                       '2026-04-12', 'Eduardo Torres',   null,  null, null),
  ('Secans de la Noguera',                   '2026-04-19', 'Eduardo Torres',   null,  null, null),
  ('La Magia del Grial',                     '2026-05-30', 'Eduardo Torres',   null,  null, null),
  ('DESPEÑACERA',                            '2026-10-17', 'Eduardo Torres',   'M30', 2,    null),
  -- Fran Valenzuela
  ('Motorland',                              '2026-01-17', 'Fran Valenzuela',  null,  null, null),
  ('XIII Rompepiernas',                      '2026-04-25', 'Fran Valenzuela',  null,  null, null),
  ('QH',                                     '2026-06-20', 'Fran Valenzuela',  null,  null, null),
  ('Montsec',                                '2026-05-16', 'Fran Valenzuela',  null,  null, null),
  -- Isaac Jones
  ('BTT Serra d''Almenara',                  '2026-09-06', 'Isaac Jones',      null,  null, null),
  ('Puro Pirineo - 1ª carrera',              '2026-06-27', 'Isaac Jones',      null,  null, null),
  ('Puro Pirineo - 2ª carrera',              '2026-06-28', 'Isaac Jones',      null,  null, null),
  ('Open Lleida XCO - Miralcamp',            '2026-09-26', 'Isaac Jones',      'Élite', 3,  null),
  ('Transbessons',                           '2026-09-27', 'Isaac Jones',      null,  null, 3),
  ('4ermites',                               '2026-10-18', 'Isaac Jones',      null,  null, null),
  ('Castellgalí',                            '2026-06-14', 'Isaac Jones',      null,  null, null),
  -- Iván Herranz
  ('4a Argilers Bike Race',                  '2026-05-10', 'Iván Herranz',     null,  null, null),
  -- José María Monge
  ('Secans de la Noguera',                   '2026-04-19', 'José María Monge', null,  null, null),
  ('La Pallaresa',                           '2026-04-25', 'José María Monge', null,  null, null),
  -- Juli Borda (la hoja le pone en M50)
  ('Hivernal del Bages',                     '2026-01-11', 'Juli Borda',       null,  null, null),
  ('La Pica',                                '2026-01-18', 'Juli Borda',       null,  null, null),
  ('XDD David Duaigües',                     '2026-03-01', 'Juli Borda',       'M50', 1,    null),
  ('Montmaneu 494 (Llarg)',                  '2026-03-22', 'Juli Borda',       'M50', 2,    null),
  ('Hivernal de Cervera',                    '2026-03-15', 'Juli Borda',       null,  null, null),
  ('RIBAROJA D''EBRE',                       '2026-04-12', 'Juli Borda',       null,  null, null),
  ('4a Argilers Bike Race',                  '2026-05-10', 'Juli Borda',       null,  null, null),
  ('BTT Serra d''Almenara',                  '2026-09-06', 'Juli Borda',       null,  null, null),
  ('A per la Cabra',                         '2026-09-13', 'Juli Borda',       null,  null, null),
  ('Emburgada Bike Race',                    '2026-09-27', 'Juli Borda',       null,  null, null),
  ('4ermites',                               '2026-10-18', 'Juli Borda',       null,  null, null),
  ('Pedals de Foc',                          '2026-06-27', 'Juli Borda',       null,  null, null),
  -- Manu Redondo
  ('Trofeo Óscar Llanos',                    '2026-03-15', 'Manu Redondo',     null,  null, null),
  ('XLV La Vall dels Avellaners',            '2026-05-17', 'Manu Redondo',     null,  null, null),
  ('LXXXI GRAN PREMIO FIESTAS DE TAMARITE DE LITERA', '2026-08-29', 'Manu Redondo', null, null, null),
  ('Critérium de Alcañiz',                   '2026-09-06', 'Manu Redondo',     null,  null, null),
  ('Villa de Binéfar',                       '2026-09-12', 'Manu Redondo',     null,  null, null),
  ('Trofeo de San Mateo',                    '2026-09-19', 'Manu Redondo',     null,  null, null),
  -- Marc Jarné
  ('Hivernal del Bages',                     '2026-01-11', 'Marc Jarné',       null,  null, null),
  ('La Pica',                                '2026-01-18', 'Marc Jarné',       null,  null, null),
  ('XDD David Duaigües',                     '2026-03-01', 'Marc Jarné',       null,  null, null),
  ('RIBAROJA D''EBRE',                       '2026-04-12', 'Marc Jarné',       null,  null, null),
  ('4a Argilers Bike Race',                  '2026-05-10', 'Marc Jarné',       null,  null, null),
  ('A per la Cabra',                         '2026-09-13', 'Marc Jarné',       null,  null, null),
  ('Emburgada Bike Race',                    '2026-09-27', 'Marc Jarné',       null,  null, null),
  ('4ermites',                               '2026-10-18', 'Marc Jarné',       null,  null, null),
  ('DESPEÑACERA',                            '2026-10-17', 'Marc Jarné',       null,  null, null),
  -- Marçal Tarragona
  ('TRANSVELILLENSE',                        '2026-03-28', 'Marçal Tarragona', 'M50', 3,    null),
  ('Vendrell XCM',                           '2026-03-01', 'Marçal Tarragona', null,  null, null),
  ('Super Cup Banyoles',                     '2026-02-22', 'Marçal Tarragona', null,  null, null),
  ('TORRELLES DE FOIX XCM',                  '2026-03-22', 'Marçal Tarragona', null,  null, null),
  ('El Catllar',                             '2026-04-19', 'Marçal Tarragona', null,  null, null),
  ('Cataluña XCUM Ultra Maratón',            '2026-05-09', 'Marçal Tarragona', null,  null, null),
  ('Across Girona',                          '2026-08-29', 'Marçal Tarragona', null,  null, null),
  ('4ermites',                               '2026-10-18', 'Marçal Tarragona', null,  null, null),
  ('TRANSISCAR',                             '2026-10-10', 'Marçal Tarragona', 'M50', 2,    null),
  ('Pedals de Foc',                          '2026-06-27', 'Marçal Tarragona', 'M50', 3,    null),
  -- Miquel Llaudet
  ('TRANSVELILLENSE',                        '2026-03-28', 'Miquel Llaudet',   'M50', 2,    null),
  ('Xco Sant Fruitós del Bages',             '2026-01-31', 'Miquel Llaudet',   null,  null, null),
  ('Super Cup Banyoles',                     '2026-02-22', 'Miquel Llaudet',   null,  null, null),
  ('Buscallada',                             '2026-05-10', 'Miquel Llaudet',   null,  null, null),
  ('TRANSISCAR',                             '2026-10-10', 'Miquel Llaudet',   'M50', 1,    null),
  ('BTT Serra d''Almenara',                  '2026-09-06', 'Miquel Llaudet',   null,  null, null),
  ('Pedals de Foc',                          '2026-06-27', 'Miquel Llaudet',   null,  null, null),
  ('DESPEÑACERA',                            '2026-10-17', 'Miquel Llaudet',   null,  2,    null),  -- la hoja dice «P2 M30»; él es M50
  -- Quim Hernández
  ('La Pallaresa',                           '2026-04-25', 'Quim Hernández',   null,  null, null),
  ('Across Girona',                          '2026-08-29', 'Quim Hernández',   null,  null, null),
  ('Mont Blanc',                             '2026-07-11', 'Quim Hernández',   null,  null, null)
) as v(race, date, runner, category, position, general_position)
join public.races   ra on ra.name = v.race and ra.date = v.date::date
join public.runners ru on ru.name = v.runner
on conflict (race_id, runner_id) do nothing;

-- 3) Puesto en la general que la hoja da y la app no tenía ------------
update public.results r set general_position = 3
from public.races ra, public.runners ru
where r.race_id = ra.id and r.runner_id = ru.id and r.general_position is null
  and ra.name = 'DESPEÑACERA' and ra.date = '2026-10-17' and ru.name = 'Dani Díaz';

commit;

-- 4) (Hecho después, una sola vez) Campeonato de Cataluña XCM del 17/05 estaba duplicado:
--    «Campeonato Cataluña BTT» (Iván) se fusiona en «Open Maxxis Marathon Castelldans (Campionat de Catalunya)» (David).
-- update results set race_id = '0c82fdb6-627c-4abb-b297-1056e4df1b4f' where race_id = 'a6deac8b-a53f-484f-8c27-170dd58001ff';
-- update chronicles set race_key = '2026-05-17|open maxxis marathon castelldans (campionat de catalunya)' where race_key = '2026-05-17|campeonato cataluna btt';
-- delete from social_posts where key = 'res|2026-05-17|campeonato cataluna btt';
-- delete from races where id = 'a6deac8b-a53f-484f-8c27-170dd58001ff';

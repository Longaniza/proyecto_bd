SET NAMES utf8mb4;

CREATE TABLE usuario (
    usuario_id       INT AUTO_INCREMENT PRIMARY KEY,
    -- Los ID de Spotify distinguen mayúsculas ("AbC" ≠ "abc"): utf8mb4_bin.
    spotify_id       VARCHAR(100) COLLATE utf8mb4_bin NOT NULL UNIQUE,
    -- UNIQUE: no puede haber dos usuarios con el mismo nombre. Con la collation
    -- por defecto (utf8mb4_0900_ai_ci) "José" y "jose" cuentan como iguales.
    nombre_usuario   VARCHAR(50)  NOT NULL UNIQUE,
    -- Las URLs de foto de Spotify (p. ej. de cuentas de Facebook) pueden pasar
    -- de 500 caracteres; 2048 es el largo práctico máximo de una URL.
    foto_perfil_url  VARCHAR(2048),
    fecha_registro   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Relación 1:N con usuario.
CREATE TABLE jam (
    jam_id        INT AUTO_INCREMENT PRIMARY KEY,
    nombre        VARCHAR(100) NOT NULL,
    descripcion   VARCHAR(500),
    estado        ENUM('ACTIVO', 'FINALIZADO') NOT NULL DEFAULT 'ACTIVO',
    fecha_inicio  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_fin     DATETIME     NULL,
    usuario_id    INT          NOT NULL,
    -- Esta columna generada vale usuario_id solo si el jam está ACTIVO (NULL si
    -- no). Su UNIQUE impide tener dos jams activos para el mismo usuario, y
    -- permite muchos jams FINALIZADOS porque UNIQUE no compara los NULL.
    -- VIRTUAL y no STORED: MySQL 8 no permite ON DELETE CASCADE en una FK cuya
    -- columna (usuario_id) alimenta una columna generada STORED (error 1215).
    usuario_activo_id INT AS (IF(estado = 'ACTIVO', usuario_id, NULL)) VIRTUAL,
    CONSTRAINT fk_jam_usuario FOREIGN KEY (usuario_id)
        REFERENCES usuario (usuario_id) ON DELETE CASCADE,
    CONSTRAINT uq_jam_un_activo_por_usuario UNIQUE (usuario_activo_id),
    CONSTRAINT chk_jam_fecha_fin CHECK ((estado = 'FINALIZADO') = (fecha_fin IS NOT NULL))
);

-- Catálogo musical (datos obtenidos de la API pública de Deezer).

CREATE TABLE artista (
    artista_id  INT AUTO_INCREMENT PRIMARY KEY,
    deezer_id   VARCHAR(100) NOT NULL UNIQUE,
    nombre      VARCHAR(200) NOT NULL,
    imagen_url  VARCHAR(500)
);

CREATE TABLE album (
    album_id           INT AUTO_INCREMENT PRIMARY KEY,
    deezer_id          VARCHAR(100) NOT NULL UNIQUE,
    nombre             VARCHAR(255) NOT NULL,
    upc                VARCHAR(20),
    cover_url          VARCHAR(500),
    fecha_lanzamiento  DATE
);

CREATE TABLE cancion (
    cancion_id         INT AUTO_INCREMENT PRIMARY KEY,
    deezer_id          VARCHAR(100) NOT NULL UNIQUE,
    titulo             VARCHAR(255) NOT NULL,
    isrc               VARCHAR(15),
    duration           INT,           -- segundos
    fecha_lanzamiento  DATE
);

CREATE TABLE album_cancion (
    album_cancion_id  INT AUTO_INCREMENT PRIMARY KEY,
    album_id          INT NOT NULL,
    cancion_id        INT NOT NULL,
    CONSTRAINT fk_albumcancion_album FOREIGN KEY (album_id)
        REFERENCES album (album_id) ON DELETE CASCADE,
    CONSTRAINT fk_albumcancion_cancion FOREIGN KEY (cancion_id)
        REFERENCES cancion (cancion_id) ON DELETE CASCADE,
    CONSTRAINT uq_album_cancion UNIQUE (album_id, cancion_id)
);

CREATE TABLE album_artista (
    album_artista_id  INT AUTO_INCREMENT PRIMARY KEY,
    album_id          INT NOT NULL,
    artista_id        INT NOT NULL,
    CONSTRAINT fk_albumartista_album FOREIGN KEY (album_id)
        REFERENCES album (album_id) ON DELETE CASCADE,
    CONSTRAINT fk_albumartista_artista FOREIGN KEY (artista_id)
        REFERENCES artista (artista_id) ON DELETE CASCADE,
    CONSTRAINT uq_album_artista UNIQUE (album_id, artista_id)
);

-- Catálogo de géneros musicales obtenidos desde la API de Deezer
-- (GET /album/{id} → genres.data). Ej.: deezer_id "132" = "Pop".
CREATE TABLE genero (
    genero_id   INT AUTO_INCREMENT PRIMARY KEY,
    deezer_id   VARCHAR(100) NOT NULL UNIQUE,
    nombre      VARCHAR(100) NOT NULL
);

-- Relación N:M entre álbumes y géneros (en Deezer el género es del álbum).
CREATE TABLE album_genero (
    album_genero_id  INT AUTO_INCREMENT PRIMARY KEY,
    album_id         INT NOT NULL,
    genero_id        INT NOT NULL,
    CONSTRAINT fk_albumgenero_album FOREIGN KEY (album_id)
        REFERENCES album (album_id) ON DELETE CASCADE,
    CONSTRAINT fk_albumgenero_genero FOREIGN KEY (genero_id)
        REFERENCES genero (genero_id) ON DELETE CASCADE,
    CONSTRAINT uq_album_genero UNIQUE (album_id, genero_id)
);

-- El orden de los artistas de una canción (principal primero) es el orden de
-- inserción: se consulta con ORDER BY cancion_artista_id.
CREATE TABLE cancion_artista (
    cancion_artista_id  INT AUTO_INCREMENT PRIMARY KEY,
    cancion_id          INT NOT NULL,
    artista_id          INT NOT NULL,
    CONSTRAINT fk_cancionartista_cancion FOREIGN KEY (cancion_id)
        REFERENCES cancion (cancion_id) ON DELETE CASCADE,
    CONSTRAINT fk_cancionartista_artista FOREIGN KEY (artista_id)
        REFERENCES artista (artista_id) ON DELETE CASCADE,
    CONSTRAINT uq_cancion_artista UNIQUE (cancion_id, artista_id)
);

-- Cada vez que se detecta una canción nueva mientras el jam está ACTIVO.
CREATE TABLE lista_jam (
    lista_jam_id      INT AUTO_INCREMENT PRIMARY KEY,
    fecha_escucha     DATETIME  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    jam_id            INT NOT NULL,
    album_cancion_id  INT NOT NULL,
    CONSTRAINT fk_listajam_jam FOREIGN KEY (jam_id)
        REFERENCES jam (jam_id) ON DELETE CASCADE,
    CONSTRAINT fk_listajam_album_cancion FOREIGN KEY (album_cancion_id)
        REFERENCES album_cancion (album_cancion_id) ON DELETE CASCADE
);

-- Usuarios registrados en la aplicación (datos iniciales). Se insertan con su
-- usuario_id para conservar los mismos ids; el siguiente usuario que se
-- registre recibirá el id 3.
INSERT INTO usuario (usuario_id, spotify_id, nombre_usuario, foto_perfil_url, fecha_registro) VALUES
    (1, '12150982854', 'José Ivanov Ramírez Tirado',
     NULL,
     '2026-12-01 01:26:57'),
    (2, '31a5rlye6wdy2comgdet6py6zhei', 'Prueba Ivanov',
     NULL,
     '2026-12-02 21:45:38');

-- ---------------------------------------------------------------------
-- Catálogo inicial: las 50 canciones del chart de Deezer del 2026-12-02
-- (GET https://api.deezer.com/chart/0/tracks?limit=50), con sus álbumes,
-- artistas y géneros. Se insertan en el orden que piden las llaves
-- foráneas: primero artista, album y genero; luego cancion; al final las
-- tablas puente (album_cancion, album_artista, cancion_artista, album_genero).
-- cancion_id sigue la posición en el chart (1 = la más escuchada).
-- ---------------------------------------------------------------------

-- Artistas de las canciones y de sus álbumes.
INSERT INTO artista (artista_id, deezer_id, nombre, imagen_url) VALUES
    (1, '134790', 'Tame Impala', 'https://cdn-images.dzcdn.net/images/artist/879015e713cc6ad6ffaeec154c027505/1000x1000-000000-80-0-0.jpg'),
    (2, '1228100', 'JENNIE', 'https://cdn-images.dzcdn.net/images/artist/944fde7e413c745dcb3534c9d057bcf1/1000x1000-000000-80-0-0.jpg'),
    (3, '15304117', 'Natanael Cano', 'https://cdn-images.dzcdn.net/images/artist/3afa81d065245355854d803b55b66681/1000x1000-000000-80-0-0.jpg'),
    (4, '216346095', 'Tito Double P', 'https://cdn-images.dzcdn.net/images/artist/2805995954743be78279fe502f5cbf07/1000x1000-000000-80-0-0.jpg'),
    (5, '239030641', 'Victor Mendivil', 'https://cdn-images.dzcdn.net/images/artist/c58a7debb2fa29e8b976b17f3286f6bb/1000x1000-000000-80-0-0.jpg'),
    (6, '272654', 'Ovi', 'https://cdn-images.dzcdn.net/images/artist/a6ba13a5dc54686b0637fb21a93b518a/1000x1000-000000-80-0-0.jpg'),
    (7, '13916083', 'Fuerza Regida', 'https://cdn-images.dzcdn.net/images/artist/171bf1e106d8a72d999146f6ace4ecc3/1000x1000-000000-80-0-0.jpg'),
    (8, '237278551', 'Grand Theft Auto VI', 'https://cdn-images.dzcdn.net/images/artist/5ac8c290e1e30a146b3231398dec6d95/1000x1000-000000-80-0-0.jpg'),
    (9, '5297021', 'KAROL G', 'https://cdn-images.dzcdn.net/images/artist/5b0aab23f8d2856951a92f3a9faf70e3/1000x1000-000000-80-0-0.jpg'),
    (10, '78332032', 'Judeline', 'https://cdn-images.dzcdn.net/images/artist/43c18277ffd3178f3814a7cc3b90234d/1000x1000-000000-80-0-0.jpg'),
    (11, '14547813', 'Rusowsky', 'https://cdn-images.dzcdn.net/images/artist/7415fc22f7b047f0081910d7f9121b8e/1000x1000-000000-80-0-0.jpg'),
    (12, '14867123', 'Ella Langley', 'https://cdn-images.dzcdn.net/images/artist/77aa9c0c9d9789bb43151a3882166d20/1000x1000-000000-80-0-0.jpg'),
    (13, '160', 'Shakira', 'https://cdn-images.dzcdn.net/images/artist/69c569506a8ff6ab0edfecbd1adf94b0/1000x1000-000000-80-0-0.jpg'),
    (14, '4338602', 'Burna Boy', 'https://cdn-images.dzcdn.net/images/artist/ad15b7f03325752d60db9e4d39c079ae/1000x1000-000000-80-0-0.jpg'),
    (15, '181157207', 'STELLA LEFTY', 'https://cdn-images.dzcdn.net/images/artist/67cc073ca1341421e400f5f6d8a102f5/1000x1000-000000-80-0-0.jpg'),
    (16, '11289472', 'Rauw Alejandro', 'https://cdn-images.dzcdn.net/images/artist/0e7b2b93b91789a054bc3f08bb3df3a8/1000x1000-000000-80-0-0.jpg'),
    (17, '6851443', 'Latin Mafia', 'https://cdn-images.dzcdn.net/images/artist/91a17f2c4523d0d5c35e34d9b2dcf29c/1000x1000-000000-80-0-0.jpg'),
    (18, '76053262', 'Fred again..', 'https://cdn-images.dzcdn.net/images/artist/3f0a4f39334266aa963038d95bbb267f/1000x1000-000000-80-0-0.jpg'),
    (19, '80365122', 'Peso Pluma', 'https://cdn-images.dzcdn.net/images/artist/dde2bf89c1e8da0aeb94436681bc3aac/1000x1000-000000-80-0-0.jpg'),
    (20, '27', 'Daft Punk', 'https://cdn-images.dzcdn.net/images/artist/638e69b9caaf9f9f3f8826febea7b543/1000x1000-000000-80-0-0.jpg'),
    (21, '103', 'Pharrell Williams', 'https://cdn-images.dzcdn.net/images/artist/1267b8781c5bff065a20dca4a3c9fda7/1000x1000-000000-80-0-0.jpg'),
    (22, '7207', 'Nile Rodgers', 'https://cdn-images.dzcdn.net/images/artist/64f826f318c84ce50ff538c01f62f1ff/1000x1000-000000-80-0-0.jpg'),
    (23, '11928391', 'Aitana', 'https://cdn-images.dzcdn.net/images/artist/41a75229e7fb63066c6b8be08ff0dbce/1000x1000-000000-80-0-0.jpg'),
    (24, '49544582', 'Chencho Corleone', 'https://cdn-images.dzcdn.net/images/artist/6089b15b162fbef01d091e7ac379c710/1000x1000-000000-80-0-0.jpg'),
    (25, '198777307', 'El Bogueto', 'https://cdn-images.dzcdn.net/images/artist/746c2b525ec4ee1b7fb7cd1601742fea/1000x1000-000000-80-0-0.jpg'),
    (26, '7961888', 'Anuel AA', 'https://cdn-images.dzcdn.net/images/artist/d128822eb60817b362b9d6e8c696e933/1000x1000-000000-80-0-0.jpg'),
    (27, '6367732', 'Yung Beef', 'https://cdn-images.dzcdn.net/images/artist/5693c50f070e70676b9b291d71b7a1c8/1000x1000-000000-80-0-0.jpg'),
    (28, '927', 'Oasis', 'https://cdn-images.dzcdn.net/images/artist/4bf3bc8291361eb562d188c2b92b7b86/1000x1000-000000-80-0-0.jpg'),
    (29, '1305912', 'Boza', 'https://cdn-images.dzcdn.net/images/artist/1716529cf9d1f57bd4e9a9fce36c542b/1000x1000-000000-80-0-0.jpg'),
    (30, '1170312', 'Elena Rose', 'https://cdn-images.dzcdn.net/images/artist/59a1a5762948820ad5e4b7757d5742ab/1000x1000-000000-80-0-0.jpg'),
    (31, '212949977', 'Neton Vega', 'https://cdn-images.dzcdn.net/images/artist/a4c20dca846b14d000f024c11609d7d1/1000x1000-000000-80-0-0.jpg'),
    (32, '5552795', 'Lenin Ramírez', 'https://cdn-images.dzcdn.net/images/artist/4a824199eb5dab461110818221b537bb/1000x1000-000000-80-0-0.jpg'),
    (33, '892', 'Coldplay', 'https://cdn-images.dzcdn.net/images/artist/3087954bca22f306324912e5ac8375c3/1000x1000-000000-80-0-0.jpg'),
    (34, '4104927', 'The Chainsmokers', 'https://cdn-images.dzcdn.net/images/artist/461231bf0a032d7b8b315e05d1b4bbd7/1000x1000-000000-80-0-0.jpg'),
    (35, '9695086', 'Jósean Log', 'https://cdn-images.dzcdn.net/images/artist/7ba4a8ceeff49d200b9931097df8995f/1000x1000-000000-80-0-0.jpg'),
    (36, '259', 'Michael Jackson', 'https://cdn-images.dzcdn.net/images/artist/97fae13b2b30e4aec2e8c9e0c7839d92/1000x1000-000000-80-0-0.jpg'),
    (37, '7201102', 'Grupo Frontera', 'https://cdn-images.dzcdn.net/images/artist/229ce047a0a51ed9e73867ae5fb3468d/1000x1000-000000-80-0-0.jpg'),
    (38, '2', 'The Clash', 'https://cdn-images.dzcdn.net/images/artist/82a5fe6ba783cf618d5394ae0b8129b9/1000x1000-000000-80-0-0.jpg'),
    (39, '325523', 'Siddhartha', 'https://cdn-images.dzcdn.net/images/artist/0f572ed218abd5e20aefa2beb490a0ac/1000x1000-000000-80-0-0.jpg'),
    (40, '335123921', 'Emi Blue', 'https://cdn-images.dzcdn.net/images/artist/094fd241ff0d4a25e4821cf9c59202f5/1000x1000-000000-80-0-0.jpg'),
    (41, '4345', 'Soda Stereo', 'https://cdn-images.dzcdn.net/images/artist/7c8fb9b4135ea113a18d7380686bc764/1000x1000-000000-80-0-0.jpg'),
    (42, '11559031', 'Manuel Turizo', 'https://cdn-images.dzcdn.net/images/artist/72bb383c1872be5312b29a859001d66a/1000x1000-000000-80-0-0.jpg'),
    (43, '4996', 'Miranda!', 'https://cdn-images.dzcdn.net/images/artist/4e835792136fd35d7d442a79ec13e9fe/1000x1000-000000-80-0-0.jpg'),
    (44, '1562681', 'Ariana Grande', 'https://cdn-images.dzcdn.net/images/artist/721d8fab84b315502de422b8d0901509/1000x1000-000000-80-0-0.jpg'),
    (45, '9896010', 'Grupo Firme', 'https://cdn-images.dzcdn.net/images/artist/bd8a34556a8cc37d8065b6045ca1fb56/1000x1000-000000-80-0-0.jpg'),
    (46, '306607671', 'ADÉLA', 'https://cdn-images.dzcdn.net/images/artist/4101eb12e685a7ea1979071c71011ced/1000x1000-000000-80-0-0.jpg'),
    (47, '65140792', 'Emmanuel Cortés', 'https://cdn-images.dzcdn.net/images/artist/8c76e4e63ffb5f702c478c5d2fc801fd/1000x1000-000000-80-0-0.jpg'),
    (48, '75798', 'Adele', 'https://cdn-images.dzcdn.net/images/artist/e5fc443d2abc03b487234ba4de65a001/1000x1000-000000-80-0-0.jpg'),
    (49, '4649104', 'Tainy', 'https://cdn-images.dzcdn.net/images/artist/c5cbc4ec49bb2e32c6419f471829e595/1000x1000-000000-80-0-0.jpg'),
    (50, '10583405', 'Bad Bunny', 'https://cdn-images.dzcdn.net/images/artist/044a3f315b041864887a8dd8709e6926/1000x1000-000000-80-0-0.jpg'),
    (51, '1272674', 'Romeo Santos', 'https://cdn-images.dzcdn.net/images/artist/0a20c1c5fb5cdd61052c915a325b3589/1000x1000-000000-80-0-0.jpg'),
    (52, '363128', 'Julion Alvarez Y Su Norteño Banda', 'https://cdn-images.dzcdn.net/images/artist/c26d4422eed91ab81295811b03960105/1000x1000-000000-80-0-0.jpg'),
    (53, '7583722', 'Gabito Ballesteros', 'https://cdn-images.dzcdn.net/images/artist/8e4eac3351c94b8ae1de0fba0c119ff0/1000x1000-000000-80-0-0.jpg'),
    (54, '5284515', 'Mon Laferte', 'https://cdn-images.dzcdn.net/images/artist/2e9ec51e69cca1c53b74db5f0727cc8b/1000x1000-000000-80-0-0.jpg'),
    (55, '242817', 'Bunbury', 'https://cdn-images.dzcdn.net/images/artist/08b73c9b2f63b5e269efda3b1f762007/1000x1000-000000-80-0-0.jpg'),
    (56, '99', 'Coolio', 'https://cdn-images.dzcdn.net/images/artist/0724e94c3a5dce2b270702cfbebc376a/1000x1000-000000-80-0-0.jpg'),
    (57, '1225601', 'L.V.', 'https://cdn-images.dzcdn.net/images/artist/04f5edf7c950068940b8d0ce23a1aeb3/1000x1000-000000-80-0-0.jpg'),
    (58, '4860761', 'J Balvin', 'https://cdn-images.dzcdn.net/images/artist/325eaa46bc25052d0e3d549d60cc8225/1000x1000-000000-80-0-0.jpg'),
    (59, '14004075', 'Luis R Conriquez', 'https://cdn-images.dzcdn.net/images/artist/4e6213607330f8b6bb1486132570a33a/1000x1000-000000-80-0-0.jpg'),
    (60, '126027192', 'Moy Bobadilla', 'https://cdn-images.dzcdn.net/images/artist/038c4b3a42e09bc8f14b2c3525b84ccc/1000x1000-000000-80-0-0.jpg');

-- Álbumes (con su UPC y portada).
INSERT INTO album (album_id, deezer_id, nombre, upc, cover_url, fecha_lanzamiento) VALUES
    (1, '910510411', 'Dracula (with JENNIE)', '196874054246', 'https://cdn-images.dzcdn.net/images/cover/b868399da682f34dcd7d98af1c0de80b/1000x1000-000000-80-0-0.jpg', '2026-02-06'),
    (2, '1100406032', 'OLIVIA LA FLAKA', '196874816158', 'https://cdn-images.dzcdn.net/images/cover/9bc04fc4e2611d2b5543f5b943d41cac/1000x1000-000000-80-0-0.jpg', '2026-09-24'),
    (3, '1117444782', 'Suzuki (from GTAVI: The Album)', '075679553683', 'https://cdn-images.dzcdn.net/images/cover/dc492b8d028525c713a52713b9bb005d/1000x1000-000000-80-0-0.jpg', '2026-10-08'),
    (4, '1048237582', 'NO ME ARREPIENTO DE SENTIR TANTO', '881061378846', 'https://cdn-images.dzcdn.net/images/cover/f794dd1931dac42fc13f938850b686c6/1000x1000-000000-80-0-0.jpg', '2026-08-07'),
    (5, '837881302', 'Choosin'' Texas', '196873638690', 'https://cdn-images.dzcdn.net/images/cover/749ad2ad7609ec768e342bec41078095/1000x1000-000000-80-0-0.jpg', '2025-10-17'),
    (6, '980745831', 'Dai Dai', '196874328590', 'https://cdn-images.dzcdn.net/images/cover/a7f9bae0243c512059298a68d09f45a1/1000x1000-000000-80-0-0.jpg', '2026-05-14'),
    (7, '937796461', 'Boston', '810129961546', 'https://cdn-images.dzcdn.net/images/cover/66d6baca9df5092af22a710ce10d39cf/1000x1000-000000-80-0-0.jpg', '2026-03-27'),
    (8, '229571852', 'Todo De Ti', '886449222681', 'https://cdn-images.dzcdn.net/images/cover/7167a61f54a62c453f4d99ee59c151a4/1000x1000-000000-80-0-0.jpg', '2021-05-20'),
    (9, '1043456602', '9 months & 50 hours', '1200214744397', 'https://cdn-images.dzcdn.net/images/cover/b945dcfb50bf0dea43fddbb196c5bd12/1000x1000-000000-80-0-0.jpg', '2026-07-31'),
    (10, '837961612', 'Deadbeat', '196873555331', 'https://cdn-images.dzcdn.net/images/cover/23b006b2e956536d97612847bbd7a3b7/1000x1000-000000-80-0-0.jpg', '2025-10-17'),
    (11, '881443862', 'DINASTÍA', '199806514993', 'https://cdn-images.dzcdn.net/images/cover/4a8457be10e5f1701a26a58eb6b689df/1000x1000-000000-80-0-0.jpg', '2025-12-25'),
    (12, '6516139', 'Get Lucky (Radio Edit - feat. Pharrell Williams and Nile Rodgers)', '886443973442', 'https://cdn-images.dzcdn.net/images/cover/bc49adb87758e0c8c4e508a9c5cce85d/1000x1000-000000-80-0-0.jpg', '2013-04-19'),
    (13, '761196781', 'CUARTO AZUL', '602478193569', 'https://cdn-images.dzcdn.net/images/cover/bb555088d6be0371389c9f18d6e25f64/1000x1000-000000-80-0-0.jpg', '2025-05-29'),
    (14, '274810572', 'Desesperados', '886449735747', 'https://cdn-images.dzcdn.net/images/cover/a37d5de6838312531d93af97e3e31463/1000x1000-000000-80-0-0.jpg', '2021-12-11'),
    (15, '876636922', 'Cuando No Era Cantante (Remix)', '698308838137', 'https://cdn-images.dzcdn.net/images/cover/73de83155476b1c1dee9f21d8a9de4f7/1000x1000-000000-80-0-0.jpg', '2025-12-10'),
    (16, '71028', 'Heathen Chemistry', '5099750866627', 'https://cdn-images.dzcdn.net/images/cover/e6275f8bdf1df45ea12a0776578a7d7a/1000x1000-000000-80-0-0.jpg', '2002-05-15'),
    (17, '589807322', 'orióN', '196872098631', 'https://cdn-images.dzcdn.net/images/cover/914ab2acfee99340d441ba8fc0808663/1000x1000-000000-80-0-0.jpg', '2024-05-29'),
    (18, '1127449561', 'Olimpo', '1963625111737', 'https://cdn-images.dzcdn.net/images/cover/93788c9e7ad7a41a284b2c80401f00ed/1000x1000-000000-80-0-0.jpg', '2026-10-23'),
    (19, '591239382', 'Reinicio', '850051431403', 'https://cdn-images.dzcdn.net/images/cover/8cfea99bd70cceb725f8d3d7058a2d8b/1000x1000-000000-80-0-0.jpg', '2024-05-24'),
    (20, '15438310', 'Something Just Like This', '886446388168', 'https://cdn-images.dzcdn.net/images/cover/2ae6c01a51296a7ec6d89c96a4fac32c/1000x1000-000000-80-0-0.jpg', '2017-02-22'),
    (21, '39539961', 'Háblate de Mí', '840095223058', 'https://cdn-images.dzcdn.net/images/cover/37b6e65194bede503b1907abb450b3a1/1000x1000-000000-80-0-0.jpg', '2016-10-14'),
    (22, '423368', 'Michael Jackson''s This Is It', '884977399295', 'https://cdn-images.dzcdn.net/images/cover/a0ad67d1beb761f2cb9f8b60e5bcf07a/1000x1000-000000-80-0-0.jpg', '2009-10-26'),
    (23, '386778487', 'Bebe Dame', '196589769763', 'https://cdn-images.dzcdn.net/images/cover/5d9a1d8469b03e577ead820a50893fed/1000x1000-000000-80-0-0.jpg', '2022-12-16'),
    (24, '6812630', 'Hits Back', '886443878709', 'https://cdn-images.dzcdn.net/images/cover/feca97420dd6f5679e7cae61d6d22438/1000x1000-000000-80-0-0.jpg', '2013-08-23'),
    (25, '288309622', '00:00', '886449813780', 'https://cdn-images.dzcdn.net/images/cover/8d3d09ad7c98d3b443e9cc0770326c91/1000x1000-000000-80-0-0.jpg', '2022-01-26'),
    (26, '992693241', 'LOBA', '824296765838', 'https://cdn-images.dzcdn.net/images/cover/ecee9b41d6cecf55138a2977cf0beb96/1000x1000-000000-80-0-0.jpg', '2026-07-16'),
    (27, '1214222', 'Me Verás Volver (Hits & Más)', '886971408324', 'https://cdn-images.dzcdn.net/images/cover/c8740ff412c45180d98441c84159f232/1000x1000-000000-80-0-0.jpg', '2007-06-28'),
    (28, '319173587', 'La Bachata', '196589129123', 'https://cdn-images.dzcdn.net/images/cover/88390e8360f6f28138ab200efd1f9a6f/1000x1000-000000-80-0-0.jpg', '2022-05-26'),
    (29, '11366648', 'El Templo del Pop', '889845778523', 'https://cdn-images.dzcdn.net/images/cover/88d629d14280f83189dc5d48a640ea84/1000x1000-000000-80-0-0.jpg', '2012-09-07'),
    (30, '619583451', 'PERO NO TE ENAMORES', '196872326017', 'https://cdn-images.dzcdn.net/images/cover/8143d19c7152e0303ecec3981ca7e267/1000x1000-000000-80-0-0.jpg', '2024-07-25'),
    (31, '991609961', 'hate that i made you love me', '881061002741', 'https://cdn-images.dzcdn.net/images/cover/020b1804e8c8a2aba6770f5b2763847b/1000x1000-000000-80-0-0.jpg', '2026-05-29'),
    (32, '824446221', 'El Comienzo', '3617226575433', 'https://cdn-images.dzcdn.net/images/cover/a870df457233b5f9f960680ce48da026/1000x1000-000000-80-0-0.jpg', '2023-08-25'),
    (33, '11396462', 'Miranda Es Imposible!', '889845778554', 'https://cdn-images.dzcdn.net/images/cover/d9b9fb4f9336acdceb807f0a736fdeb1/1000x1000-000000-80-0-0.jpg', '2009-08-10'),
    (34, '1064827231', 'PRIMA', '881061182917', 'https://cdn-images.dzcdn.net/images/cover/68502d8730fa4ce6a41e2cb4db6d2fb7/1000x1000-000000-80-0-0.jpg', '2026-09-04'),
    (35, '709256041', 'Memorias <3', '197953846561', 'https://cdn-images.dzcdn.net/images/cover/8c76e4e63ffb5f702c478c5d2fc801fd/1000x1000-000000-80-0-0.jpg', '2023-07-21'),
    (36, '8307448', 'Skyfall', '886443673632', 'https://cdn-images.dzcdn.net/images/cover/81e6d7baa7f47b804704922412e7a014/1000x1000-000000-80-0-0.jpg', '2012-10-04'),
    (37, '493225711', 'DATA', '196922654572', 'https://cdn-images.dzcdn.net/images/cover/e73a2afb469cd0f06777b24b156d3f82/1000x1000-000000-80-0-0.jpg', '2023-10-14'),
    (38, '6793599', 'Propuesta Indecente', '886444114004', 'https://cdn-images.dzcdn.net/images/cover/b5477cc2ddd3f8037e91bd49b8e79fc5/1000x1000-000000-80-0-0.jpg', '2013-07-30'),
    (39, '510995651', 'PRESENTE', '602458700190', 'https://cdn-images.dzcdn.net/images/cover/5ebc634960b689ffd9bccc77306f6c7b/1000x1000-000000-80-0-0.jpg', '2023-11-17'),
    (40, '430985247', 'un x100to', '197188732554', 'https://cdn-images.dzcdn.net/images/cover/8d2a9be13d164862ccb9a10ade01b0cf/1000x1000-000000-80-0-0.jpg', '2023-04-17'),
    (41, '777674821', 'Porque La Demora', '5021732853547', 'https://cdn-images.dzcdn.net/images/cover/b37555cd0a17e1591bac8a644d2d8e9d/1000x1000-000000-80-0-0.jpg', '2025-07-01'),
    (42, '40448501', 'La Trenza', '602557612677', 'https://cdn-images.dzcdn.net/images/cover/5ee558ffdce01b3f88bf8b98470fa82c/1000x1000-000000-80-0-0.jpg', '2017-04-28'),
    (43, '279124722', 'Gangsta''s Paradise', '081227515461', 'https://cdn-images.dzcdn.net/images/cover/a123b2c32996a8c8664a82cb4219ce0c/1000x1000-000000-80-0-0.jpg', '1995-10-31'),
    (44, '101490842', 'OASIS', '602508052514', 'https://cdn-images.dzcdn.net/images/cover/ef1cb84fc7b70a390d80af20768cf065/1000x1000-000000-80-0-0.jpg', '2019-06-28'),
    (45, '790001481', 'Chula Vente', '196873445045', 'https://cdn-images.dzcdn.net/images/cover/b10c642afb1a799efa97b16a3eee57b1/1000x1000-000000-80-0-0.jpg', '2025-07-24'),
    (46, '737550021', 'Arriba La Moyombiza (En Vivo)', '198704450488', 'https://cdn-images.dzcdn.net/images/cover/77f68fd48c72aa23db2b9fb98ffee2f4/1000x1000-000000-80-0-0.jpg', '2025-04-10');

-- Géneros de los álbumes.
INSERT INTO genero (genero_id, deezer_id, nombre) VALUES
    (1, '85', 'Alternativo'),
    (2, '86', 'Indie Pop'),
    (3, '87', 'Indie Rock'),
    (4, '113', 'Dance'),
    (5, '65', 'Música Mexicana'),
    (6, '116', 'Rap/Hip Hop'),
    (7, '197', 'Latino'),
    (8, '84', 'Country'),
    (9, '132', 'Pop'),
    (10, '138', 'Pop latino'),
    (11, '122', 'Reggaetón'),
    (12, '152', 'Rock'),
    (13, '106', 'Electro'),
    (14, '110', 'Electro Pop/Electro Rock'),
    (15, '111', 'Techno/House'),
    (16, '134', 'Pop Internacional'),
    (17, '165', 'R&B'),
    (18, '168', 'Disco'),
    (19, '169', 'Soul & Funk'),
    (20, '2', 'Música Africana'),
    (21, '144', 'Reggae'),
    (22, '133', 'Indie Pop/Folk'),
    (23, '155', 'Hard Rock'),
    (24, '156', 'Rock y Roll/Rockabilly'),
    (25, '108', 'Dubstep'),
    (26, '58', 'Banda/Grupero'),
    (27, '71', 'Cumbia'),
    (28, '160', 'Rock Latino'),
    (29, '173', 'Películas/Juegos'),
    (30, '174', 'Scores de Películas');

-- Las 50 canciones, en el orden del chart.
INSERT INTO cancion (cancion_id, deezer_id, titulo, isrc, duration, fecha_lanzamiento) VALUES
    (1, '3818963601', 'Dracula (with JENNIE)', 'USQX92600464', 209, '2026-02-06'),
    (2, '4295468912', 'OLIVIA LA FLAKA', 'QZ9QQ2600469', 336, '2026-09-24'),
    (3, '4337604802', 'Suzuki (from GTAVI: The Album)', 'USAT22607218', 111, '2026-10-08'),
    (4, '4208859922', 'BbY WOW', 'USUG12607940', 225, '2026-08-07'),
    (5, '3602074142', 'Choosin'' Texas', 'USSM12504190', 232, '2025-10-17'),
    (6, '4015341011', 'Dai Dai', 'USQX92602558', 223, '2026-05-14'),
    (7, '3895241341', 'Boston', 'QZJ842603468', 170, '2026-03-27'),
    (8, '1370066842', 'Todo De Ti', 'USSD12100202', 203, '2021-05-20'),
    (9, '4195078842', 'Te Estoy Correteando', 'GBAHS2600518', 193, '2026-07-31'),
    (10, '3602329332', 'Loser', 'USQX92504224', 223, '2025-10-17'),
    (11, '3729422322', 'daño', 'QMFMG2586999', 197, '2025-12-25'),
    (12, '66609426', 'Get Lucky (Radio Edit - feat. Pharrell Williams and Nile Rodgers)', 'USQX91300809', 248, '2013-04-19'),
    (13, '3380325281', 'SUPERESTRELLA', 'ESUM72500492', 184, '2025-05-29'),
    (14, '1563415072', 'Desesperados', 'USSD12100779', 224, '2021-12-11'),
    (15, '3714656922', 'Cuando No Era Cantante (Remix)', 'GXD7V2653123', 327, '2025-12-10'),
    (16, '532768', 'Stop Crying Your Heart Out', 'GBBQY0202057', 303, '2002-07-01'),
    (17, '2811566892', 'orióN', 'USSD12400220', 241, '2024-05-29'),
    (18, '4363078011', 'Olimpo', 'USANG2633552', 149, '2026-10-23'),
    (19, '2815968902', 'Todo Lo Fue', 'USE7D2400076', 192, '2024-05-24'),
    (20, '142706538', 'Something Just Like This', 'USQX91700278', 247, '2017-02-22'),
    (21, '347228761', 'Doma', 'QZ5AB1610258', 188, '2016-10-14'),
    (22, '4603408', 'Billie Jean', 'USSM19902991', 293, '2009-10-26'),
    (23, '2070349777', 'Bebe Dame', 'QZ9QQ2200182', 271, '2022-12-16'),
    (24, '69505566', 'Should I Stay or Should I Go (Remastered)', 'GBARL1200670', 186, '2013-08-26'),
    (25, '1624595412', '00:00', 'MXF202100003', 215, '2022-01-26'),
    (26, '4049002451', 'LOBA', 'GBWUL2636620', 145, '2026-07-16'),
    (27, '13247459', 'De Música Ligera Remasterizado 2007', 'ARFSB0700930', 213, '2007-06-28'),
    (28, '1753549417', 'La Bachata', 'QZDYA1800087', 162, '2022-05-26'),
    (29, '109085608', 'Perfecta', 'ARF840700407', 225, '2008-04-01'),
    (30, '2907303891', 'PERO NO TE ENAMORES', 'QZ9QQ2400410', 184, '2024-07-25'),
    (31, '3729422272', 'dopamina', 'QMFMG2587003', 185, '2025-12-25'),
    (32, '4045817471', 'hate that i made you love me', 'USUM72601821', 198, '2026-05-29'),
    (33, '3564489561', 'EL AMOR DE SU VIDA', 'DGA062382895', 165, '2023-08-25'),
    (34, '109383952', 'Tu Misterioso Alguien', 'ARF840900708', 244, '2009-07-25'),
    (35, '4250696681', 'Nicole Kidman', 'USUM72606032', 181, '2026-09-04'),
    (36, '13247454', 'Persiana Americana Remasterizado 2007', 'ARFSB0700903', 292, '2007-06-28'),
    (37, '3221797071', 'Amor', 'QZNWV2360167', 199, '2023-07-28'),
    (38, '82715364', 'Skyfall', 'GBBKS1200164', 286, '2012-10-04'),
    (39, '2907303761', 'NEL', 'QZ9QQ2400397', 149, '2024-07-25'),
    (40, '2473410281', 'MOJABI GHOST', 'USA2P2331985', 232, '2023-10-11'),
    (41, '69305455', 'Propuesta Indecente', 'USSD11300197', 235, '2013-07-30'),
    (42, '2536866491', 'Regalo De Dios', 'QZ7HP2300092', 186, '2023-11-17'),
    (43, '2242449097', 'un x100to', 'QM6N22311285', 194, '2023-04-17'),
    (44, '3429241701', 'Perlas Negras', 'QZ9QQ2500398', 203, '2025-07-01'),
    (45, '353121641', 'Mi Buen Amor', 'MXUM71700642', 226, '2017-04-28'),
    (46, '1584416372', 'Gangsta''s Paradise', 'USTB10400128', 240, '1995-10-02'),
    (47, '109085614', 'Don', 'ARF840400173', 183, '2008-04-01'),
    (48, '702421822', 'LA CANCIÓN', 'USUM71911618', 242, '2019-06-28'),
    (49, '3465949921', 'Chula Vente', 'USQX92504015', 242, '2025-07-24'),
    (50, '3309760191', 'Tus Mentiras (En Vivo)', 'USA2P2516308', 280, '2025-04-10');

-- Versión de cada canción: en qué álbum está.
INSERT INTO album_cancion (album_cancion_id, album_id, cancion_id) VALUES
    (1, 1, 1),
    (2, 2, 2),
    (3, 3, 3),
    (4, 4, 4),
    (5, 5, 5),
    (6, 6, 6),
    (7, 7, 7),
    (8, 8, 8),
    (9, 9, 9),
    (10, 10, 10),
    (11, 11, 11),
    (12, 12, 12),
    (13, 13, 13),
    (14, 14, 14),
    (15, 15, 15),
    (16, 16, 16),
    (17, 17, 17),
    (18, 18, 18),
    (19, 19, 19),
    (20, 20, 20),
    (21, 21, 21),
    (22, 22, 22),
    (23, 23, 23),
    (24, 24, 24),
    (25, 25, 25),
    (26, 26, 26),
    (27, 27, 27),
    (28, 28, 28),
    (29, 29, 29),
    (30, 30, 30),
    (31, 11, 31),
    (32, 31, 32),
    (33, 32, 33),
    (34, 33, 34),
    (35, 34, 35),
    (36, 27, 36),
    (37, 35, 37),
    (38, 36, 38),
    (39, 30, 39),
    (40, 37, 40),
    (41, 38, 41),
    (42, 39, 42),
    (43, 40, 43),
    (44, 41, 44),
    (45, 42, 45),
    (46, 43, 46),
    (47, 29, 47),
    (48, 44, 48),
    (49, 45, 49),
    (50, 46, 50);

-- Artistas de cada álbum.
INSERT INTO album_artista (album_artista_id, album_id, artista_id) VALUES
    (1, 1, 1),
    (2, 1, 2),
    (3, 2, 3),
    (4, 2, 4),
    (5, 2, 5),
    (6, 2, 6),
    (7, 3, 7),
    (8, 3, 8),
    (9, 4, 9),
    (10, 5, 12),
    (11, 6, 13),
    (12, 6, 14),
    (13, 7, 15),
    (14, 8, 16),
    (15, 9, 18),
    (16, 9, 17),
    (17, 10, 1),
    (18, 11, 19),
    (19, 11, 4),
    (20, 12, 20),
    (21, 12, 21),
    (22, 12, 22),
    (23, 13, 23),
    (24, 14, 16),
    (25, 14, 24),
    (26, 15, 25),
    (27, 15, 26),
    (28, 15, 7),
    (29, 15, 27),
    (30, 16, 28),
    (31, 17, 29),
    (32, 17, 30),
    (33, 18, 31),
    (34, 18, 7),
    (35, 19, 32),
    (36, 20, 34),
    (37, 20, 33),
    (38, 21, 35),
    (39, 22, 36),
    (40, 23, 7),
    (41, 23, 37),
    (42, 24, 38),
    (43, 25, 39),
    (44, 26, 40),
    (45, 27, 41),
    (46, 28, 42),
    (47, 29, 43),
    (48, 30, 7),
    (49, 31, 44),
    (50, 32, 37),
    (51, 33, 43),
    (52, 34, 46),
    (53, 35, 47),
    (54, 36, 48),
    (55, 37, 49),
    (56, 38, 51),
    (57, 39, 52),
    (58, 40, 37),
    (59, 40, 50),
    (60, 41, 3),
    (61, 42, 54),
    (62, 43, 56),
    (63, 44, 58),
    (64, 44, 50),
    (65, 45, 59),
    (66, 45, 7),
    (67, 45, 31),
    (68, 46, 60);

-- Artistas de cada canción, el principal primero (el orden es cancion_artista_id).
INSERT INTO cancion_artista (cancion_artista_id, cancion_id, artista_id) VALUES
    (1, 1, 1),
    (2, 1, 2),
    (3, 2, 3),
    (4, 2, 4),
    (5, 2, 5),
    (6, 2, 6),
    (7, 3, 7),
    (8, 3, 8),
    (9, 4, 9),
    (10, 4, 10),
    (11, 4, 11),
    (12, 5, 12),
    (13, 6, 13),
    (14, 6, 14),
    (15, 7, 15),
    (16, 8, 16),
    (17, 9, 17),
    (18, 9, 18),
    (19, 10, 1),
    (20, 11, 19),
    (21, 11, 4),
    (22, 12, 20),
    (23, 12, 21),
    (24, 12, 22),
    (25, 13, 23),
    (26, 14, 16),
    (27, 14, 24),
    (28, 15, 25),
    (29, 15, 26),
    (30, 15, 7),
    (31, 15, 27),
    (32, 16, 28),
    (33, 17, 29),
    (34, 17, 30),
    (35, 18, 31),
    (36, 18, 7),
    (37, 19, 32),
    (38, 20, 33),
    (39, 20, 34),
    (40, 21, 35),
    (41, 22, 36),
    (42, 23, 7),
    (43, 23, 37),
    (44, 24, 38),
    (45, 25, 39),
    (46, 26, 40),
    (47, 27, 41),
    (48, 28, 42),
    (49, 29, 43),
    (50, 30, 7),
    (51, 31, 19),
    (52, 31, 4),
    (53, 32, 44),
    (54, 33, 37),
    (55, 33, 45),
    (56, 34, 43),
    (57, 35, 46),
    (58, 36, 41),
    (59, 37, 47),
    (60, 38, 48),
    (61, 39, 7),
    (62, 40, 49),
    (63, 40, 50),
    (64, 41, 51),
    (65, 42, 52),
    (66, 43, 37),
    (67, 43, 50),
    (68, 44, 3),
    (69, 44, 53),
    (70, 45, 54),
    (71, 45, 55),
    (72, 46, 56),
    (73, 46, 57),
    (74, 47, 43),
    (75, 48, 58),
    (76, 48, 50),
    (77, 49, 59),
    (78, 49, 7),
    (79, 49, 31),
    (80, 50, 60);

-- Géneros de cada álbum.
INSERT INTO album_genero (album_genero_id, album_id, genero_id) VALUES
    (1, 1, 1),
    (2, 1, 2),
    (3, 1, 3),
    (4, 1, 4),
    (5, 2, 5),
    (6, 2, 6),
    (7, 3, 5),
    (8, 3, 7),
    (9, 4, 7),
    (10, 5, 8),
    (11, 5, 9),
    (12, 6, 4),
    (13, 6, 6),
    (14, 6, 9),
    (15, 6, 10),
    (16, 7, 8),
    (17, 7, 9),
    (18, 8, 4),
    (19, 8, 6),
    (20, 8, 11),
    (21, 8, 9),
    (22, 8, 10),
    (23, 8, 12),
    (24, 8, 7),
    (25, 9, 13),
    (26, 9, 4),
    (27, 10, 1),
    (28, 10, 2),
    (29, 10, 3),
    (30, 10, 4),
    (31, 11, 5),
    (32, 12, 13),
    (33, 12, 14),
    (34, 12, 15),
    (35, 12, 4),
    (36, 12, 9),
    (37, 12, 16),
    (38, 12, 12),
    (39, 12, 17),
    (40, 12, 18),
    (41, 12, 19),
    (42, 13, 9),
    (43, 13, 7),
    (44, 14, 20),
    (45, 14, 6),
    (46, 14, 11),
    (47, 14, 21),
    (48, 14, 17),
    (49, 14, 7),
    (50, 15, 11),
    (51, 15, 7),
    (52, 16, 1),
    (53, 16, 2),
    (54, 16, 3),
    (55, 16, 9),
    (56, 16, 22),
    (57, 16, 12),
    (58, 16, 23),
    (59, 16, 24),
    (60, 17, 20),
    (61, 17, 4),
    (62, 17, 6),
    (63, 17, 11),
    (64, 17, 9),
    (65, 17, 10),
    (66, 17, 21),
    (67, 17, 7),
    (68, 18, 7),
    (69, 19, 5),
    (70, 19, 7),
    (71, 20, 1),
    (72, 20, 2),
    (73, 20, 3),
    (74, 20, 13),
    (75, 20, 25),
    (76, 20, 15),
    (77, 20, 4),
    (78, 20, 9),
    (79, 20, 12),
    (80, 21, 1),
    (81, 21, 2),
    (82, 21, 3),
    (83, 22, 9),
    (84, 22, 16),
    (85, 22, 12),
    (86, 23, 26),
    (87, 23, 27),
    (88, 23, 7),
    (89, 24, 1),
    (90, 24, 3),
    (91, 24, 9),
    (92, 24, 16),
    (93, 24, 12),
    (94, 25, 1),
    (95, 25, 2),
    (96, 25, 3),
    (97, 25, 12),
    (98, 25, 28),
    (99, 26, 20),
    (100, 26, 13),
    (101, 26, 7),
    (102, 27, 12),
    (103, 27, 28),
    (104, 27, 7),
    (105, 28, 9),
    (106, 28, 10),
    (107, 28, 7),
    (108, 29, 9),
    (109, 29, 10),
    (110, 29, 7),
    (111, 30, 5),
    (112, 30, 13),
    (113, 30, 4),
    (114, 31, 9),
    (115, 32, 5),
    (116, 33, 9),
    (117, 33, 10),
    (118, 33, 7),
    (119, 34, 9),
    (120, 35, 5),
    (121, 36, 1),
    (122, 36, 2),
    (123, 36, 9),
    (124, 36, 22),
    (125, 36, 12),
    (126, 36, 17),
    (127, 36, 29),
    (128, 36, 30),
    (129, 37, 6),
    (130, 37, 11),
    (131, 38, 9),
    (132, 38, 10),
    (133, 38, 7),
    (134, 39, 5),
    (135, 39, 7),
    (136, 40, 27),
    (137, 40, 7),
    (138, 41, 6),
    (139, 41, 7),
    (140, 42, 12),
    (141, 42, 7),
    (142, 43, 6),
    (143, 43, 17),
    (144, 44, 6),
    (145, 44, 7),
    (146, 45, 6),
    (147, 45, 7),
    (148, 46, 5),
    (149, 46, 7);

-- ---------------------------------------------------------------------
-- Jams de ejemplo: 5 por usuario, todos FINALIZADOS, en los últimos 28 días.
-- Las fechas se calculan desde NOW() al cargar el script, así que siempre
-- caen dentro del periodo de 30 días de los tops y del resumen.
-- ---------------------------------------------------------------------
INSERT INTO jam (jam_id, nombre, descripcion, estado, fecha_inicio, fecha_fin, usuario_id) VALUES
    (1, 'Camino al trabajo', 'Lo que suena en el carro por la mañana', 'FINALIZADO', NOW() - INTERVAL 27 DAY, NOW() - INTERVAL 27 DAY + INTERVAL 1934 SECOND, 1),
    (2, 'Fiesta de viernes', NULL, 'FINALIZADO', NOW() - INTERVAL 21 DAY, NOW() - INTERVAL 21 DAY + INTERVAL 1962 SECOND, 1),
    (3, 'Tarde de estudio', 'Música tranquila para concentrarse', 'FINALIZADO', NOW() - INTERVAL 14 DAY, NOW() - INTERVAL 14 DAY + INTERVAL 1994 SECOND, 1),
    (4, 'Clásicos', NULL, 'FINALIZADO', NOW() - INTERVAL 8 DAY, NOW() - INTERVAL 8 DAY + INTERVAL 2392 SECOND, 1),
    (5, 'Domingo tranquilo', NULL, 'FINALIZADO', NOW() - INTERVAL 2 DAY, NOW() - INTERVAL 2 DAY + INTERVAL 2028 SECOND, 1),
    (6, 'Gimnasio', 'Para entrenar con energía', 'FINALIZADO', NOW() - INTERVAL 25 DAY, NOW() - INTERVAL 25 DAY + INTERVAL 1688 SECOND, 2),
    (7, 'Carretera', NULL, 'FINALIZADO', NOW() - INTERVAL 18 DAY, NOW() - INTERVAL 18 DAY + INTERVAL 1862 SECOND, 2),
    (8, 'Noche de bachata', NULL, 'FINALIZADO', NOW() - INTERVAL 12 DAY, NOW() - INTERVAL 12 DAY + INTERVAL 1999 SECOND, 2),
    (9, 'Rock en español', 'Soda Stereo, Miranda! y más', 'FINALIZADO', NOW() - INTERVAL 6 DAY, NOW() - INTERVAL 6 DAY + INTERVAL 1746 SECOND, 2),
    (10, 'Lo más sonado', NULL, 'FINALIZADO', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY + INTERVAL 1762 SECOND, 2);

-- Escuchas de cada jam: 5 canciones distintas por jam, varias repetidas
-- (nunca la misma dos veces seguidas, RN-06). Cada escucha empieza cuando
-- termina la anterior (según la duración de la canción). album_cancion_id es
-- la versión que sonó; en el catálogo inicial coincide con cancion_id.
INSERT INTO lista_jam (lista_jam_id, jam_id, album_cancion_id, fecha_escucha) VALUES
    (1, 1, 1, NOW() - INTERVAL 27 DAY + INTERVAL 60 SECOND),  -- Dracula (with JENNIE)
    (2, 1, 4, NOW() - INTERVAL 27 DAY + INTERVAL 269 SECOND),  -- BbY WOW
    (3, 1, 1, NOW() - INTERVAL 27 DAY + INTERVAL 494 SECOND),  -- Dracula (with JENNIE)
    (4, 1, 4, NOW() - INTERVAL 27 DAY + INTERVAL 703 SECOND),  -- BbY WOW
    (5, 1, 1, NOW() - INTERVAL 27 DAY + INTERVAL 928 SECOND),  -- Dracula (with JENNIE)
    (6, 1, 11, NOW() - INTERVAL 27 DAY + INTERVAL 1137 SECOND),  -- daño
    (7, 1, 20, NOW() - INTERVAL 27 DAY + INTERVAL 1334 SECOND),  -- Something Just Like This
    (8, 1, 22, NOW() - INTERVAL 27 DAY + INTERVAL 1581 SECOND),  -- Billie Jean
    (9, 2, 8, NOW() - INTERVAL 21 DAY + INTERVAL 60 SECOND),  -- Todo De Ti
    (10, 2, 4, NOW() - INTERVAL 21 DAY + INTERVAL 263 SECOND),  -- BbY WOW
    (11, 2, 8, NOW() - INTERVAL 21 DAY + INTERVAL 488 SECOND),  -- Todo De Ti
    (12, 2, 28, NOW() - INTERVAL 21 DAY + INTERVAL 691 SECOND),  -- La Bachata
    (13, 2, 4, NOW() - INTERVAL 21 DAY + INTERVAL 853 SECOND),  -- BbY WOW
    (14, 2, 8, NOW() - INTERVAL 21 DAY + INTERVAL 1078 SECOND),  -- Todo De Ti
    (15, 2, 14, NOW() - INTERVAL 21 DAY + INTERVAL 1281 SECOND),  -- Desesperados
    (16, 2, 28, NOW() - INTERVAL 21 DAY + INTERVAL 1505 SECOND),  -- La Bachata
    (17, 2, 41, NOW() - INTERVAL 21 DAY + INTERVAL 1667 SECOND),  -- Propuesta Indecente
    (18, 3, 20, NOW() - INTERVAL 14 DAY + INTERVAL 60 SECOND),  -- Something Just Like This
    (19, 3, 38, NOW() - INTERVAL 14 DAY + INTERVAL 307 SECOND),  -- Skyfall
    (20, 3, 16, NOW() - INTERVAL 14 DAY + INTERVAL 593 SECOND),  -- Stop Crying Your Heart Out
    (21, 3, 20, NOW() - INTERVAL 14 DAY + INTERVAL 896 SECOND),  -- Something Just Like This
    (22, 3, 27, NOW() - INTERVAL 14 DAY + INTERVAL 1143 SECOND),  -- De Música Ligera Remasterizado 2007
    (23, 3, 36, NOW() - INTERVAL 14 DAY + INTERVAL 1356 SECOND),  -- Persiana Americana Remasterizado 2007
    (24, 3, 38, NOW() - INTERVAL 14 DAY + INTERVAL 1648 SECOND),  -- Skyfall
    (25, 4, 46, NOW() - INTERVAL 8 DAY + INTERVAL 60 SECOND),  -- Gangsta's Paradise
    (26, 4, 22, NOW() - INTERVAL 8 DAY + INTERVAL 300 SECOND),  -- Billie Jean
    (27, 4, 46, NOW() - INTERVAL 8 DAY + INTERVAL 593 SECOND),  -- Gangsta's Paradise
    (28, 4, 12, NOW() - INTERVAL 8 DAY + INTERVAL 833 SECOND),  -- Get Lucky (Radio Edit - feat. Pharrell Williams and Nile Rodgers)
    (29, 4, 46, NOW() - INTERVAL 8 DAY + INTERVAL 1081 SECOND),  -- Gangsta's Paradise
    (30, 4, 22, NOW() - INTERVAL 8 DAY + INTERVAL 1321 SECOND),  -- Billie Jean
    (31, 4, 24, NOW() - INTERVAL 8 DAY + INTERVAL 1614 SECOND),  -- Should I Stay or Should I Go (Remastered)
    (32, 4, 36, NOW() - INTERVAL 8 DAY + INTERVAL 1800 SECOND),  -- Persiana Americana Remasterizado 2007
    (33, 4, 46, NOW() - INTERVAL 8 DAY + INTERVAL 2092 SECOND),  -- Gangsta's Paradise
    (34, 5, 31, NOW() - INTERVAL 2 DAY + INTERVAL 60 SECOND),  -- dopamina
    (35, 5, 1, NOW() - INTERVAL 2 DAY + INTERVAL 245 SECOND),  -- Dracula (with JENNIE)
    (36, 5, 31, NOW() - INTERVAL 2 DAY + INTERVAL 454 SECOND),  -- dopamina
    (37, 5, 45, NOW() - INTERVAL 2 DAY + INTERVAL 639 SECOND),  -- Mi Buen Amor
    (38, 5, 1, NOW() - INTERVAL 2 DAY + INTERVAL 865 SECOND),  -- Dracula (with JENNIE)
    (39, 5, 11, NOW() - INTERVAL 2 DAY + INTERVAL 1074 SECOND),  -- daño
    (40, 5, 31, NOW() - INTERVAL 2 DAY + INTERVAL 1271 SECOND),  -- dopamina
    (41, 5, 38, NOW() - INTERVAL 2 DAY + INTERVAL 1456 SECOND),  -- Skyfall
    (42, 5, 45, NOW() - INTERVAL 2 DAY + INTERVAL 1742 SECOND),  -- Mi Buen Amor
    (43, 6, 3, NOW() - INTERVAL 25 DAY + INTERVAL 60 SECOND),  -- Suzuki (from GTAVI: The Album)
    (44, 6, 30, NOW() - INTERVAL 25 DAY + INTERVAL 171 SECOND),  -- PERO NO TE ENAMORES
    (45, 6, 3, NOW() - INTERVAL 25 DAY + INTERVAL 355 SECOND),  -- Suzuki (from GTAVI: The Album)
    (46, 6, 23, NOW() - INTERVAL 25 DAY + INTERVAL 466 SECOND),  -- Bebe Dame
    (47, 6, 3, NOW() - INTERVAL 25 DAY + INTERVAL 737 SECOND),  -- Suzuki (from GTAVI: The Album)
    (48, 6, 30, NOW() - INTERVAL 25 DAY + INTERVAL 848 SECOND),  -- PERO NO TE ENAMORES
    (49, 6, 3, NOW() - INTERVAL 25 DAY + INTERVAL 1032 SECOND),  -- Suzuki (from GTAVI: The Album)
    (50, 6, 39, NOW() - INTERVAL 25 DAY + INTERVAL 1143 SECOND),  -- NEL
    (51, 6, 2, NOW() - INTERVAL 25 DAY + INTERVAL 1292 SECOND),  -- OLIVIA LA FLAKA
    (52, 7, 49, NOW() - INTERVAL 18 DAY + INTERVAL 60 SECOND),  -- Chula Vente
    (53, 7, 19, NOW() - INTERVAL 18 DAY + INTERVAL 302 SECOND),  -- Todo Lo Fue
    (54, 7, 49, NOW() - INTERVAL 18 DAY + INTERVAL 494 SECOND),  -- Chula Vente
    (55, 7, 18, NOW() - INTERVAL 18 DAY + INTERVAL 736 SECOND),  -- Olimpo
    (56, 7, 19, NOW() - INTERVAL 18 DAY + INTERVAL 885 SECOND),  -- Todo Lo Fue
    (57, 7, 44, NOW() - INTERVAL 18 DAY + INTERVAL 1077 SECOND),  -- Perlas Negras
    (58, 7, 49, NOW() - INTERVAL 18 DAY + INTERVAL 1280 SECOND),  -- Chula Vente
    (59, 7, 50, NOW() - INTERVAL 18 DAY + INTERVAL 1522 SECOND),  -- Tus Mentiras (En Vivo)
    (60, 8, 6, NOW() - INTERVAL 12 DAY + INTERVAL 60 SECOND),  -- Dai Dai
    (61, 8, 28, NOW() - INTERVAL 12 DAY + INTERVAL 283 SECOND),  -- La Bachata
    (62, 8, 14, NOW() - INTERVAL 12 DAY + INTERVAL 445 SECOND),  -- Desesperados
    (63, 8, 6, NOW() - INTERVAL 12 DAY + INTERVAL 669 SECOND),  -- Dai Dai
    (64, 8, 28, NOW() - INTERVAL 12 DAY + INTERVAL 892 SECOND),  -- La Bachata
    (65, 8, 41, NOW() - INTERVAL 12 DAY + INTERVAL 1054 SECOND),  -- Propuesta Indecente
    (66, 8, 8, NOW() - INTERVAL 12 DAY + INTERVAL 1289 SECOND),  -- Todo De Ti
    (67, 8, 14, NOW() - INTERVAL 12 DAY + INTERVAL 1492 SECOND),  -- Desesperados
    (68, 8, 6, NOW() - INTERVAL 12 DAY + INTERVAL 1716 SECOND),  -- Dai Dai
    (69, 9, 29, NOW() - INTERVAL 6 DAY + INTERVAL 60 SECOND),  -- Perfecta
    (70, 9, 34, NOW() - INTERVAL 6 DAY + INTERVAL 285 SECOND),  -- Tu Misterioso Alguien
    (71, 9, 27, NOW() - INTERVAL 6 DAY + INTERVAL 529 SECOND),  -- De Música Ligera Remasterizado 2007
    (72, 9, 36, NOW() - INTERVAL 6 DAY + INTERVAL 742 SECOND),  -- Persiana Americana Remasterizado 2007
    (73, 9, 29, NOW() - INTERVAL 6 DAY + INTERVAL 1034 SECOND),  -- Perfecta
    (74, 9, 34, NOW() - INTERVAL 6 DAY + INTERVAL 1259 SECOND),  -- Tu Misterioso Alguien
    (75, 9, 47, NOW() - INTERVAL 6 DAY + INTERVAL 1503 SECOND),  -- Don
    (76, 10, 1, NOW() - INTERVAL 1 DAY + INTERVAL 60 SECOND),  -- Dracula (with JENNIE)
    (77, 10, 3, NOW() - INTERVAL 1 DAY + INTERVAL 269 SECOND),  -- Suzuki (from GTAVI: The Album)
    (78, 10, 1, NOW() - INTERVAL 1 DAY + INTERVAL 380 SECOND),  -- Dracula (with JENNIE)
    (79, 10, 2, NOW() - INTERVAL 1 DAY + INTERVAL 589 SECOND),  -- OLIVIA LA FLAKA
    (80, 10, 1, NOW() - INTERVAL 1 DAY + INTERVAL 925 SECOND),  -- Dracula (with JENNIE)
    (81, 10, 3, NOW() - INTERVAL 1 DAY + INTERVAL 1134 SECOND),  -- Suzuki (from GTAVI: The Album)
    (82, 10, 4, NOW() - INTERVAL 1 DAY + INTERVAL 1245 SECOND),  -- BbY WOW
    (83, 10, 5, NOW() - INTERVAL 1 DAY + INTERVAL 1470 SECOND);  -- Choosin' Texas

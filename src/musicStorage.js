const DB_NAME = "JusicDatabase";
const STORE_NAME = "musicFiles";
const DB_VERSION = 1;

// =========================================
// OPEN DATABASE
// =========================================

function openDatabase() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) {
            reject(new Error("IndexedDB is not supported by this browser."));
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;

            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, {
                    keyPath: "id"
                });
            }
        };

        request.onsuccess = () => {
            const db = request.result;

            db.onversionchange = () => {
                db.close();
            };

            resolve(db);
        };

        request.onerror = () => {
            reject(request.error || new Error("Could not open music database."));
        };

        request.onblocked = () => {
            console.warn("Music database upgrade is blocked by another connection.");
        };
    });
}

// =========================================
// SAVE AUDIO FILE
// =========================================

export async function saveAudioFile(id, file) {
    if (!id || !file) {
        throw new Error("A valid song ID and audio file are required.");
    }

    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        let transaction;

        try {
            transaction = db.transaction(STORE_NAME, "readwrite");

            const store = transaction.objectStore(STORE_NAME);

            store.put({
                id,
                file
            });

            transaction.oncomplete = () => {
                db.close();
                resolve(true);
            };

            transaction.onerror = () => {
                db.close();
                reject(transaction.error || new Error("Could not save audio file."));
            };

            transaction.onabort = () => {
                db.close();
                reject(transaction.error || new Error("Audio save was cancelled."));
            };
        } catch (error) {
            db.close();
            reject(error);
        }
    });
}

// =========================================
// GET AUDIO FILE
// =========================================

export async function getAudioFile(id) {
    if (!id) return null;

    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        let transaction;
        let result = null;

        try {
            transaction = db.transaction(STORE_NAME, "readonly");

            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(id);

            request.onsuccess = () => {
                if (request.result && request.result.file) {
                    result = request.result.file;
                }
            };

            transaction.oncomplete = () => {
                db.close();
                resolve(result);
            };

            transaction.onerror = () => {
                db.close();
                reject(transaction.error || new Error("Could not retrieve audio file."));
            };

            transaction.onabort = () => {
                db.close();
                reject(transaction.error || new Error("Audio retrieval was cancelled."));
            };
        } catch (error) {
            db.close();
            reject(error);
        }
    });
}

// =========================================
// DELETE AUDIO FILE AND ARTWORK
// =========================================

export async function deleteAudioFile(id) {
    if (!id) return false;

    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        let transaction;

        try {
            transaction = db.transaction(STORE_NAME, "readwrite");

            transaction.objectStore(STORE_NAME).delete(id);

            transaction.oncomplete = () => {
                db.close();
                resolve(true);
            };

            transaction.onerror = () => {
                db.close();
                reject(transaction.error || new Error("Could not delete song."));
            };

            transaction.onabort = () => {
                db.close();
                reject(transaction.error || new Error("Song deletion was cancelled."));
            };
        } catch (error) {
            db.close();
            reject(error);
        }
    });
}

// =========================================
// SAVE SONG ARTWORK
// =========================================

export async function saveSongArtwork(id, artworkFile) {
    if (!id || !artworkFile) {
        throw new Error("A valid song ID and artwork file are required.");
    }

    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        let transaction;

        try {
            transaction = db.transaction(STORE_NAME, "readwrite");

            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(id);

            request.onsuccess = () => {
                const record = request.result;

                if (!record) {
                    transaction.abort();
                    return;
                }

                record.artwork = artworkFile;
                store.put(record);
            };

            request.onerror = () => {
                transaction.abort();
            };

            transaction.oncomplete = () => {
                db.close();
                resolve(true);
            };

            transaction.onerror = () => {
                db.close();
                reject(transaction.error || new Error("Could not save artwork."));
            };

            transaction.onabort = () => {
                db.close();
                reject(transaction.error || new Error("Song was not found or artwork save was cancelled."));
            };
        } catch (error) {
            db.close();
            reject(error);
        }
    });
}

// =========================================
// GET SONG ARTWORK
// =========================================

export async function getSongArtwork(id) {
    if (!id) return null;

    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        let transaction;
        let artwork = null;

        try {
            transaction = db.transaction(STORE_NAME, "readonly");

            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(id);

            request.onsuccess = () => {
                const record = request.result;

                if (record && record.artwork) {
                    artwork = record.artwork;
                }
            };

            transaction.oncomplete = () => {
                db.close();
                resolve(artwork);
            };

            transaction.onerror = () => {
                db.close();
                reject(transaction.error || new Error("Could not retrieve artwork."));
            };

            transaction.onabort = () => {
                db.close();
                reject(transaction.error || new Error("Artwork retrieval was cancelled."));
            };
        } catch (error) {
            db.close();
            reject(error);
        }
    });
}
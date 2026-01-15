import util from 'node:util';

export function assignDBMethods(db) {
    Object.assign(db, {
        runQuery: util.promisify(db.run.bind(db)),
        getOne: util.promisify(db.get.bind(db)),
        getAll: util.promisify(db.all.bind(db)),
    });
}
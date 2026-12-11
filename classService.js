import { db }
from "./firebase.js";

import {
    collection,
    getDocs
}
from
"https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

export async function loadClasses() {

    const snapshot =
        await getDocs(
            collection(
                db,
                "classes"
            )
        );

    const result = [];

    snapshot.forEach(doc => {

        result.push({

            id: doc.id,

            ...doc.data(),
            name: String(doc.data().name || doc.id)

        });

    });

    result.sort(
        (a,b)=>
        String(a.name || a.id).localeCompare(
            String(b.name || b.id)
        )
    );

    return result;
}
